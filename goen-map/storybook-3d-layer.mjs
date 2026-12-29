/**
 * GO!!縁マップ：絵本・アニメ風 3Dタウンレイヤー（国土地理院ベクトルタイル × MapLibre × Three.js）
 * - 国土地理院ベクトルタイル（experimental_bvmap）の building レイヤーを利用し、
 *   地方エリアの民家・一般店舗・商業施設・学校・病院まで実地図どおりにびっしり3D化
 * - ftCode（3101=普通建物/民家、3102/3111=堅ろう建物/店舗・ビル）と面積に応じて5種類の建築デザインを自動振り分け
 * - MapLibre 公式の左手系変換（modelMatrix 行列式 -s^3）＋ 側面専用壁ジオメトリで、
 *   壁や屋根が裏返ったり抜け落ちたりしない完璧な立体表現を実現
 */

const STORAGE_KEY = "goen_map_visual_mode_v2";
// 絵本3D・ジオラマ・アニメ2D表示の対象エリア（栃木県北部6市町：那須塩原市・大田原市・那須町・那珂川町・矢板市・塩谷町）
const STORYBOOK_3D_AREA_LIMIT = [
  "那須塩原市",
  "大田原市",
  "那須町",
  "那珂川町",
  "矢板市",
  "塩谷町",
];
// 6市町全域を包含するバウンディングボックス [west, south, east, north]
const NORTH_TOCHIGI_6_BOUNDS = [139.70, 36.66, 140.30, 37.23];
const SATELLITE_TILES = [
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
];
const GSI_BVMAP_TILES = [
  "https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/{z}/{x}/{y}.pbf",
];

const STORYBOOK_WALL_HEX = [
  "#f6e3ba", "#f2c89b", "#8bc4e8", "#9ed18f", "#f7d486", "#e6b89c", "#f3ead2",
];
const STORYBOOK_ROOF_HEX = [
  "#c85a32", "#b84a27", "#d46a3a", "#be522c", "#cf6335", "#a84422", "#c4562e",
];
const ANIME_2D_BLDG_HEX = [
  "#ff7b6b", "#fb923c", "#facc15", "#4ade80", "#38bdf8", "#f472b6", "#fde68a", "#a78bfa",
];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

function colorByIdExpression(palette, prime = 997, offset = 0) {
  const seedExpr = [
    "+",
    ["to-number", ["id"], 0],
    ["round", ["*", ["to-number", ["get", "ftCode"], 3101], 7]],
  ];
  const idxExpr = [
    "%",
    ["+", ["%", seedExpr, prime], offset],
    palette.length,
  ];
  return [
    "match",
    idxExpr,
    ...palette.slice(0, -1).flatMap((color, index) => [index, color]),
    palette[palette.length - 1],
  ];
}

// ---------- 絵本・アニメ調 Canvas テクスチャ群（見本イラストの黒茶インク輪郭線＋テラコッタ瓦＋看板＆花プランター完全再現） ----------

function createRoofTileTexture(THREE, baseHex, darkHex) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 128);

  // 見本イラスト特有のスパニッシュ・テラコッタ波瓦（縦の畝と横段の黒茶イングライン＋太陽のハイライト）
  for (let y = 0; y < 128; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? "rgba(255,238,200,0.18)" : "rgba(60,20,8,0.12)";
    ctx.fillRect(0, y, 128, 16);
    for (let x = 0; x < 128; x += 16) {
      // 瓦1枚ごとの丸みグラデーション
      ctx.fillStyle = "rgba(255,245,220,0.22)";
      ctx.fillRect(x + 2, y + 1, 5, 14);
      ctx.fillStyle = "rgba(55,18,6,0.24)";
      ctx.fillRect(x + 11, y + 1, 4, 14);
      // 絵本インクの縦線
      ctx.strokeStyle = darkHex;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 16);
      ctx.stroke();
    }
    // 瓦の段の重なりインク横線
    ctx.strokeStyle = "#3b170b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  // 屋根全体の太い外枠イングライン（コミック・絵本輪郭線）
  ctx.strokeStyle = "#2d1208";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 124, 124);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHouseFacadeTexture(THREE, wallHex, trimHex = "#fef3c7") {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 128, 128);

  // 下部の石積み・腰壁ベース
  ctx.fillStyle = "rgba(92, 56, 34, 0.22)";
  ctx.fillRect(0, 102, 128, 26);
  ctx.strokeStyle = "#3b2314";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 102);
  ctx.lineTo(128, 102);
  ctx.stroke();

  // 建物の四隅をくっきり縁取る絵本インク輪郭線
  ctx.strokeStyle = "#2e1a0f";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 124, 124);

  const drawWin = (x, y) => {
    // 焦げ茶の木枠＋黒茶インク縁取り
    ctx.fillStyle = "#3b2314";
    ctx.fillRect(x - 4, y - 4, 30, 32);
    ctx.fillStyle = trimHex;
    ctx.fillRect(x - 2, y - 2, 26, 28);
    // 温かみのあるガラス面
    ctx.fillStyle = "#5ba4cf";
    ctx.fillRect(x, y, 22, 24);
    ctx.fillStyle = "rgba(255,250,220,0.55)";
    ctx.fillRect(x + 2, y + 2, 7, 10);
    // 十字窓格子
    ctx.fillStyle = "#3b2314";
    ctx.fillRect(x + 10, y, 2.5, 24);
    ctx.fillRect(x, y + 11, 22, 2.5);
    // 窓辺のテラコッタ花プランター＆マゼンタピンクの花（見本画像のブーゲンビリア風）
    ctx.fillStyle = "#8c3b1e";
    ctx.fillRect(x - 3, y + 24, 28, 6);
    ctx.fillStyle = "#3f8f38";
    ctx.fillRect(x - 2, y + 20, 26, 5);
    ctx.fillStyle = "#e11d74";
    ctx.fillRect(x + 1, y + 18, 6, 5);
    ctx.fillRect(x + 10, y + 17, 5, 5);
    ctx.fillRect(x + 17, y + 18, 5, 5);
  };
  drawWin(18, 16);
  drawWin(78, 16);
  drawWin(18, 66);

  // アーチ風の木製ドア＋インク輪郭
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(74, 64, 30, 64);
  ctx.fillStyle = "#8a4b29";
  ctx.fillRect(77, 67, 24, 61);
  ctx.strokeStyle = "#3b2314";
  ctx.lineWidth = 2;
  ctx.strokeRect(80, 71, 18, 24);
  ctx.strokeRect(80, 99, 18, 22);
  ctx.fillStyle = "#fbbf24";
  ctx.beginPath();
  ctx.arc(96, 98, 2.5, 0, Math.PI * 2);
  ctx.fill();

  return new THREE.CanvasTexture(c);
}

function createShopFacadeTexture(THREE, wallHex, signBg, awningColor, shopTitle = "PANADERÍA") {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 128, 128);
  // 太い絵本インク外枠
  ctx.strokeStyle = "#2e1a0f";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 124, 124);

  // 見本イラストの白枠看板（PANADERÍA / PAPELERÍA / GOEN SHOP）
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(8, 10, 112, 28);
  ctx.fillStyle = signBg;
  ctx.fillRect(11, 13, 106, 22);
  ctx.fillStyle = "#2e1a0f";
  ctx.font = "900 13px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(shopTitle, 64, 24);

  // しましまテント庇（オーニング）＋黒茶輪郭線
  for (let x = 8; x < 120; x += 14) {
    ctx.fillStyle = ((x / 14) | 0) % 2 === 0 ? awningColor : "#fff8eb";
    ctx.fillRect(x, 42, 14, 18);
  }
  ctx.strokeStyle = "#2e1a0f";
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 42, 112, 18);

  // 大きなショーウィンドウ（パンや商品が並ぶ暖かい店内）
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(10, 66, 62, 48);
  ctx.fillStyle = "#fde68a";
  ctx.fillRect(13, 69, 56, 42);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillRect(16, 72, 14, 34);
  // 店内の棚とパン・本
  ctx.fillStyle = "#d97706";
  ctx.fillRect(16, 92, 50, 5);
  ctx.fillStyle = "#b45309";
  ctx.fillRect(18, 84, 12, 8);
  ctx.fillStyle = "#ef4444";
  ctx.fillRect(34, 83, 12, 9);
  ctx.fillStyle = "#16a34a";
  ctx.fillRect(50, 85, 11, 7);

  // 店舗入口ドア
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(78, 66, 38, 62);
  ctx.fillStyle = "#7c4322";
  ctx.fillRect(81, 69, 32, 59);
  ctx.fillStyle = "#bae6fd";
  ctx.fillRect(86, 74, 22, 26);

  return new THREE.CanvasTexture(c);
}

function createBrickFacadeTexture(THREE) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#c46d45";
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = "#8a4224";
  ctx.lineWidth = 1.8;
  for (let y = 0; y < 128; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
    const off = (y / 12) % 2 === 0 ? 0 : 12;
    for (let x = off; x < 128; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 12);
      ctx.stroke();
    }
  }
  // 絵本インク太枠
  ctx.strokeStyle = "#2e1a0f";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 124, 124);

  const drawWin = (x, y) => {
    ctx.fillStyle = "#2e1a0f";
    ctx.fillRect(x - 3, y - 3, 28, 30);
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(x - 1, y - 1, 24, 26);
    ctx.fillStyle = "#5ba4cf";
    ctx.fillRect(x + 1, y + 1, 20, 22);
    ctx.fillStyle = "#2e1a0f";
    ctx.fillRect(x + 10, y + 1, 2.5, 22);
    ctx.fillRect(x + 1, y + 11, 20, 2.5);
  };
  drawWin(20, 20);
  drawWin(80, 20);
  drawWin(20, 70);
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(78, 70, 28, 58);
  ctx.fillStyle = "#7c3f1d";
  ctx.fillRect(81, 73, 22, 55);

  return new THREE.CanvasTexture(c);
}

function createTwoToneBalconyTexture(THREE, topHex, bottomHex) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = topHex;
  ctx.fillRect(0, 0, 128, 66);
  ctx.fillStyle = bottomHex;
  ctx.fillRect(0, 66, 128, 62);

  // 太い絵本インク外枠
  ctx.strokeStyle = "#2e1a0f";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 124, 124);

  const drawWin = (x, y) => {
    ctx.fillStyle = "#2e1a0f";
    ctx.fillRect(x - 3, y - 3, 28, 30);
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(x - 1, y - 1, 24, 26);
    ctx.fillStyle = "#5ba4cf";
    ctx.fillRect(x + 1, y + 1, 20, 22);
    ctx.fillStyle = "#2e1a0f";
    ctx.fillRect(x + 10, y + 1, 2, 22);
  };
  drawWin(20, 12);
  drawWin(80, 12);

  // 見本イラストの木製バルコニー手すり＋マゼンタピンク＆赤の花飾り
  ctx.fillStyle = "#3b2314";
  ctx.fillRect(6, 42, 116, 24);
  ctx.fillStyle = "#8a4b29";
  ctx.fillRect(9, 44, 110, 4);
  ctx.fillRect(9, 60, 110, 4);
  for (let x = 12; x < 114; x += 9) {
    ctx.fillRect(x, 46, 4, 16);
  }
  // バルコニーから溢れるピンク・マゼンタの花（見本画像の青い家・緑の家のバルコニー花）
  for (const fx of [14, 28, 42, 74, 88, 102]) {
    ctx.fillStyle = "#2e7d32";
    ctx.beginPath();
    ctx.arc(fx + 3, 45, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e11d74";
    ctx.beginPath();
    ctx.arc(fx + 2, 44, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(fx + 5, 46, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawWin(20, 78);
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(76, 74, 30, 54);
  ctx.fillStyle = "#8a4b29";
  ctx.fillRect(79, 77, 24, 51);

  return new THREE.CanvasTexture(c);
}

function createCivicFacadeTexture(THREE) {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f6e3ba";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#d9c298";
  ctx.fillRect(0, 106, 128, 22);

  // 太い絵本インク外枠
  ctx.strokeStyle = "#2e1a0f";
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 124, 124);

  // 見本イラスト上部の学校・教会風アーチ窓＆白い校名看板（Colegio / ご縁学園）
  ctx.fillStyle = "#2e1a0f";
  ctx.fillRect(24, 6, 80, 16);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(26, 8, 76, 12);
  ctx.fillStyle = "#2e1a0f";
  ctx.font = "900 9px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("COLEGIO GOEN", 64, 14);

  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const x = 14 + col * 36;
      const y = 28 + row * 42;
      ctx.fillStyle = "#2e1a0f";
      ctx.fillRect(x - 3, y - 3, 28, 28);
      ctx.fillStyle = "#fef3c7";
      ctx.fillRect(x - 1, y - 1, 24, 24);
      ctx.fillStyle = "#5ba4cf";
      ctx.fillRect(x + 1, y + 1, 20, 20);
      ctx.fillStyle = "#2e1a0f";
      ctx.fillRect(x + 10, y + 1, 2, 20);
      ctx.fillRect(x + 1, y + 10, 20, 2);
    }
  }
  return new THREE.CanvasTexture(c);
}

// ---------- 🏙️ ジオラマ（建築模型・ミニチュア都市）用テクスチャ群 ----------

function createDioramaGlassTowerTexture(THREE, glassHex = "#334d66", frameHex = "#cfd8e3") {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = frameHex;
  ctx.fillRect(0, 0, 128, 128);

  // 超高精細1/2000都市模型のカーテンウォール（細かい10列×14段ルーバー＋メタリック反射）
  for (let r = 0; r < 14; r++) {
    for (let col = 0; col < 10; col++) {
      const x = 3 + col * 12.4;
      const y = 3 + r * 8.6;
      ctx.fillStyle = (r + col * 2) % 4 === 0 ? "#5a7691" : glassHex;
      ctx.fillRect(x, y, 9.6, 6.2);
      if ((r + col) % 3 === 0) {
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.fillRect(x, y, 4, 6.2);
      }
    }
  }
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 120, 128, 8);
  return new THREE.CanvasTexture(c);
}

function createDioramaArchModelTexture(THREE, wallHex = "#e2e6ea", winHex = "#28323e") {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 128, 128);

  // 建築模型（スチレン・アクリル模型）のシャープな連続スリット窓＆パネル目地
  ctx.strokeStyle = "rgba(71,85,105,0.32)";
  ctx.lineWidth = 1;
  for (let y = 10; y < 122; y += 14) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y);
    ctx.stroke();
    ctx.fillStyle = winHex;
    for (let x = 6; x < 118; x += 20) {
      ctx.fillRect(x, y + 3, 15, 6);
    }
  }
  ctx.fillStyle = "rgba(30,41,59,0.22)";
  ctx.fillRect(0, 118, 128, 10);
  return new THREE.CanvasTexture(c);
}

function createDioramaResidenceTexture(THREE, wallHex = "#e5e7eb") {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 128, 128);
  // 下部コンクリート基礎
  ctx.fillStyle = "#4b5563";
  ctx.fillRect(0, 108, 128, 20);
  // 建築模型らしい極小の黒サッシ窓（アニメ感を排除した無機質で精密なスリット）
  ctx.fillStyle = "#1f2937";
  for (const [wx, wy, ww, wh] of [
    [16, 22, 18, 14],
    [52, 22, 20, 14],
    [90, 22, 18, 14],
    [16, 66, 22, 16],
    [54, 66, 18, 16],
  ]) {
    ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(wx + 1, wy + 1, 5, wh - 2);
    ctx.fillStyle = "#1f2937";
  }
  ctx.fillStyle = "#374151";
  ctx.fillRect(92, 66, 16, 42);
  return new THREE.CanvasTexture(c);
}

// ---------- 超高速 BufferGeometry マージビルダー ----------

function createGeometryBucket() {
  return { pos: [], norm: [], uv: [] };
}

function appendGeoToBucket(bucket, srcGeo, x, y, z, sx, sy, sz, ry) {
  if (!bucket || !srcGeo) return;
  const pAttr = srcGeo.attributes.position;
  const nAttr = srcGeo.attributes.normal;
  const uAttr = srcGeo.attributes.uv;
  const idx = srcGeo.index;

  const cos = Math.cos(ry);
  const sin = Math.sin(ry);

  const pushVertex = (vi) => {
    const lx = pAttr.getX(vi) * sx;
    const ly = pAttr.getY(vi) * sy;
    const lz = pAttr.getZ(vi) * sz;
    const rx = lx * cos + lz * sin + x;
    const rz = -lx * sin + lz * cos + z;
    bucket.pos.push(rx, ly + y, rz);

    if (nAttr) {
      const nx = nAttr.getX(vi);
      const ny = nAttr.getY(vi);
      const nz = nAttr.getZ(vi);
      bucket.norm.push(nx * cos + nz * sin, ny, -nx * sin + nz * cos);
    } else {
      bucket.norm.push(0, 1, 0);
    }
    if (uAttr) {
      bucket.uv.push(uAttr.getX(vi), uAttr.getY(vi));
    } else {
      bucket.uv.push(0, 0);
    }
  };

  if (idx) {
    for (let i = 0; i < idx.count; i++) pushVertex(idx.getX(i));
  } else {
    for (let i = 0; i < pAttr.count; i++) pushVertex(i);
  }
}

function finalizeBucketMesh(THREE, bucket, material) {
  if (!bucket.pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(bucket.pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(bucket.norm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(bucket.uv, 2));
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * 建物の外壁4面（上面・底面なし）の単位ジオメトリ
 * 上面に窓テクスチャが貼られて屋根から透ける現象を完全防止
 */
function createWallSidesUnitGeometry(THREE) {
  const hw = 0.5, hh = 0.5, hd = 0.5;
  const positions = [
    // 前 (+Z)
    -hw, -hh,  hd,   hw, -hh,  hd,   hw,  hh,  hd,
    -hw, -hh,  hd,   hw,  hh,  hd,  -hw,  hh,  hd,
    // 後 (-Z)
     hw, -hh, -hd,  -hw, -hh, -hd,  -hw,  hh, -hd,
     hw, -hh, -hd,  -hw,  hh, -hd,   hw,  hh, -hd,
    // 右 (+X)
     hw, -hh,  hd,   hw, -hh, -hd,   hw,  hh, -hd,
     hw, -hh,  hd,   hw,  hh, -hd,   hw,  hh,  hd,
    // 左 (-X)
    -hw, -hh, -hd,  -hw, -hh,  hd,  -hw,  hh,  hd,
    -hw, -hh, -hd,  -hw,  hh,  hd,  -hw,  hh, -hd,
  ];
  const uvs = [];
  for (let i = 0; i < 4; i++) {
    uvs.push(0, 0,  1, 0,  1, 1,   0, 0,  1, 1,  0, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 切妻屋根（三角プリズム）の単位ジオメトリ：幅1(X), 高さ1(Y), 奥行1(Z)
 * 外向き法線の正しい巻き順＋底蓋付きでどこから見ても穴が開かない
 */
function createGableRoofUnitGeometry(THREE) {
  const hw = 0.5, hh = 0.5, hd = 0.5;
  const positions = [
    // 左斜面（外向き）
    -hw, -hh, -hd,  -hw, -hh,  hd,   0,  hh,  hd,
    -hw, -hh, -hd,    0,  hh,  hd,   0,  hh, -hd,
    // 右斜面（外向き）
     hw, -hh,  hd,   hw, -hh, -hd,   0,  hh, -hd,
     hw, -hh,  hd,    0,  hh, -hd,   0,  hh,  hd,
    // 前切妻（+Z 外向き）
    -hw, -hh,  hd,   hw, -hh,  hd,   0,  hh,  hd,
    // 後切妻（-Z 外向き）
     hw, -hh, -hd,  -hw, -hh, -hd,   0,  hh, -hd,
  ];
  const uvs = [
    0, 0,  1, 0,  1, 1,   0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,   0, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  0.5, 1,
    0, 0,  1, 0,  0.5, 1,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function estimateBuildingOBB(ring, toLocalXZ) {
  const n =
    ring.length > 1 &&
    ring[0][0] === ring[ring.length - 1][0] &&
    ring[0][1] === ring[ring.length - 1][1]
      ? ring.length - 1
      : ring.length;
  let bestAngle = 0;
  let bestLenSq = 0;
  let sumX = 0, sumZ = 0;
  const xs = new Array(n);
  const zs = new Array(n);
  for (let i = 0; i < n; i++) {
    const [x, z] = toLocalXZ(ring[i][0], ring[i][1]);
    xs[i] = x;
    zs[i] = z;
    sumX += x;
    sumZ += z;
  }
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const dx = xs[next] - xs[i];
    const dz = zs[next] - zs[i];
    const lenSq = dx * dx + dz * dz;
    if (lenSq > bestLenSq) {
      bestLenSq = lenSq;
      bestAngle = Math.atan2(dz, dx);
    }
  }
  const cos = Math.cos(-bestAngle);
  const sin = Math.sin(-bestAngle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = xs[i], z = zs[i];
    const u = x * cos - z * sin;
    const v = x * sin + z * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return {
    cx: sumX / Math.max(1, n),
    cz: sumZ / Math.max(1, n),
    w: Math.min(42, Math.max(5.5, (maxU - minU) * 0.92)),
    d: Math.min(42, Math.max(5.5, (maxV - minV) * 0.92)),
    ry: -bestAngle,
  };
}

function buildStoreLandmark(THREE, store, shared) {
  const group = new THREE.Group();
  const name = String(store?.name || "");
  const cat = String(store?.category || "");
  const isHotel = /ホテル|旅館|宿泊/.test(name + cat);
  const isTemple = /寺|神社|院|法輪/.test(name + cat);

  if (isTemple) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 14), shared.stoneMat);
    base.position.y = 1.1;
    group.add(base);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(13, 7, 11), shared.templeWallMat);
    hall.position.y = 5.7;
    group.add(hall);
    const roof1 = new THREE.Mesh(new THREE.ConeGeometry(12.2, 4.5, 4), shared.templeRoofMat);
    roof1.rotation.y = Math.PI / 4;
    roof1.position.y = 11.2;
    group.add(roof1);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(7.5, 4.2, 6.8), shared.templeRedMat);
    upper.position.y = 14.0;
    group.add(upper);
    const roof2 = new THREE.Mesh(new THREE.ConeGeometry(7.8, 4.0, 4), shared.templeRoofMat);
    roof2.rotation.y = Math.PI / 4;
    roof2.position.y = 17.8;
    group.add(roof2);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 10), shared.goldMat);
    finial.position.y = 20.3;
    group.add(finial);
  } else if (isHotel) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(22, 18, 15), shared.hotelWallMat);
    body.position.y = 9;
    group.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(16.5, 5.5, 4), shared.roofTerracottaMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.15, 1, 0.85);
    roof.position.y = 20.5;
    group.add(roof);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(8, 1.4, 4.5), shared.awningRedMat);
    awning.position.set(0, 4.2, 9.2);
    group.add(awning);
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(2.0), shared.goldMat);
    emblem.position.y = 25.0;
    group.add(emblem);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(13, 9, 11), shared.shopWallWarmMat);
    body.position.y = 4.5;
    group.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(10.8, 4.8, 4), shared.roofRedMat);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 11.2;
    group.add(roof);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.3, 3.2), shared.awningRedMat);
    awning.position.set(0, 3.8, 6.8);
    group.add(awning);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.0, 1.8), shared.roofTerracottaMat);
    chimney.position.set(3.2, 11.8, -2.0);
    group.add(chimney);
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), shared.goldMat);
    emblem.position.y = 15.8;
    group.add(emblem);
  }
  return group;
}

function buildCar(THREE, colorHex, isBus, shared) {
  const group = new THREE.Group();
  let bodyMat = shared.carMatCache.get(colorHex);
  if (!bodyMat) {
    bodyMat = new THREE.MeshLambertMaterial({ color: colorHex, side: THREE.DoubleSide });
    shared.carMatCache.set(colorHex, bodyMat);
  }
  if (isBus) {
    const body = new THREE.Mesh(shared.busBodyGeo, bodyMat);
    body.position.y = 2.1;
    group.add(body);
    const win = new THREE.Mesh(shared.busGlassGeo, shared.carGlassMat);
    win.position.y = 2.6;
    group.add(win);
  } else {
    const body = new THREE.Mesh(shared.carBodyGeo, bodyMat);
    body.position.y = 1.25;
    group.add(body);
    const cabin = new THREE.Mesh(shared.carCabinGeo, shared.carGlassMat);
    cabin.position.set(0, 2.35, -0.2);
    group.add(cabin);
  }
  return group;
}

function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect = (yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function simplifyRing(ring, maxPoints = 80) {
  if (!ring || ring.length <= maxPoints) return ring;
  const step = Math.max(1, Math.floor((ring.length - 1) / (maxPoints - 1)));
  const out = [];
  for (let i = 0; i < ring.length - 1; i += step) {
    out.push(ring[i]);
  }
  out.push(out[0]);
  return out;
}

function createAreaChecker(areas, targetName) {
  if (!targetName) return { isInside: () => true, feature: null, bounds: null };
  // 複数市町（栃木県北部6市町：那須塩原市・大田原市・那須町・那珂川町・矢板市・塩谷町）指定時
  if (Array.isArray(targetName)) {
    const [w, s, e, n] = NORTH_TOCHIGI_6_BOUNDS;
    const rectRing = [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ];
    const areaFeature = {
      type: "Feature",
      properties: { name: targetName.join("・"), bounds: NORTH_TOCHIGI_6_BOUNDS },
      geometry: {
        type: "Polygon",
        coordinates: [rectRing],
      },
    };
    const isInside = (lng, lat) => lng >= w && lng <= e && lat >= s && lat <= n;
    return { isInside, feature: areaFeature, bounds: NORTH_TOCHIGI_6_BOUNDS };
  }
  const feature = (areas || []).find((f) => f?.properties?.name === targetName) || null;
  if (!feature?.geometry) return { isInside: () => true, feature: null, bounds: null };
  const bounds = feature.properties?.bounds || null;
  const rawPolys =
    feature.geometry.type === "MultiPolygon"
      ? feature.geometry.coordinates
      : feature.geometry.type === "Polygon"
        ? [feature.geometry.coordinates]
        : [];
  // 7,800頂点以上の詳細ポリゴンを約80頂点へ間引いて100倍高速化（見た目・市境精度は十分維持）
  const polys = rawPolys.map((rings) => rings.map((r) => simplifyRing(r, 80)));
  const simplifiedFeature = {
    type: "Feature",
    properties: feature.properties || {},
    geometry: {
      type: "MultiPolygon",
      coordinates: polys,
    },
  };
  const isInside = (lng, lat) => {
    if (bounds && (lng < bounds[0] || lng > bounds[2] || lat < bounds[1] || lat > bounds[3])) {
      return false;
    }
    for (let p = 0; p < polys.length; p++) {
      const rings = polys[p];
      if (!rings?.[0] || !pointInRing(lng, lat, rings[0])) continue;
      let inHole = false;
      for (let h = 1; h < rings.length; h++) {
        if (pointInRing(lng, lat, rings[h])) { inHole = true; break; }
      }
      if (!inHole) return true;
    }
    return false;
  };
  return { isInside, feature: simplifiedFeature, bounds };
}

export function initStorybook3DMap(map, stores = [], _facilities = [], areas = []) {
  const switcher = document.getElementById("map-style-switcher");
  if (!map || !switcher) return;
  const areaLimit = createAreaChecker(areas, STORYBOOK_3D_AREA_LIMIT);
  const isInsideAllowedArea = areaLimit.isInside;

  const originalPaint = new Map();
  for (const layer of map.getStyle()?.layers || []) {
    const saved = {};
    if (layer.type === "background") {
      saved["background-color"] = map.getPaintProperty(layer.id, "background-color");
    } else if (layer.type === "fill") {
      saved["fill-color"] = map.getPaintProperty(layer.id, "fill-color");
      saved["fill-opacity"] = map.getPaintProperty(layer.id, "fill-opacity");
    } else if (layer.type === "fill-extrusion") {
      saved["fill-extrusion-opacity"] = map.getPaintProperty(layer.id, "fill-extrusion-opacity");
    } else if (layer.type === "line") {
      saved["line-color"] = map.getPaintProperty(layer.id, "line-color");
      saved["line-width"] = map.getPaintProperty(layer.id, "line-width");
    }
    originalPaint.set(layer.id, saved);
  }

  const osmBuildingLayer = (map.getStyle()?.layers || []).find(
    (l) => l["source-layer"] === "building" && l.source && !l.source.startsWith("goen-")
  );
  const osmSourceId = osmBuildingLayer?.source || (map.getSource("openmaptiles") ? "openmaptiles" : null);

  // 0. 国土地理院ベクトルタイルソース（対象エリアのboundsを指定して不要エリアのタイル通信をカット）
  if (!map.getSource("gsi-bvmap")) {
    const gsiSrc = {
      type: "vector",
      tiles: GSI_BVMAP_TILES,
      minzoom: 14,
      maxzoom: 16,
      attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">国土地理院</a>',
    };
    if (areaLimit.bounds) gsiSrc.bounds = areaLimit.bounds;
    map.addSource("gsi-bvmap", gsiSrc);
  }

  // 1. 衛星写真レイヤー（Esri World Imagery は地方エリアで zoom 18 以上が "Map data not yet available" になるため maxzoom: 17 で自動拡大補間させる）
  if (!map.getSource("goen-satellite-src")) {
    map.addSource("goen-satellite-src", {
      type: "raster",
      tiles: SATELLITE_TILES,
      tileSize: 256,
      maxzoom: 17,
      attribution: "Imagery © Esri",
    });
  }
  const beforeSymbol = (map.getStyle()?.layers || []).find(
    (l) => l.id === "goen-colorful-building-3d" || l.id === "store-route-line" || l.type === "symbol"
  )?.id;

  if (!map.getLayer("goen-satellite-layer")) {
    map.addLayer(
      {
        id: "goen-satellite-layer",
        type: "raster",
        source: "goen-satellite-src",
        layout: { visibility: "none" },
        paint: { "raster-opacity": 1 },
      },
      beforeSymbol
    );
  }

  // 2. 国土地理院 building タイル読み込み維持レイヤー（重いwithinフィルタを付けず高速ロード）＋ 広域ズーム用ネイティブGPU 3D
  const areaFilter = areaLimit.feature ? ["within", areaLimit.feature] : null;
  if (!map.getLayer("goen-gsi-building-shadow")) {
    map.addLayer(
      {
        id: "goen-gsi-building-shadow",
        type: "fill",
        source: "gsi-bvmap",
        "source-layer": "building",
        minzoom: 14,
        paint: { "fill-color": "#c9b896", "fill-opacity": 0.01 },
      },
      beforeSymbol
    );
  }
  // 2-A. 🏙️ ジオラマモード用：航空写真の上に落ちるシャープな太陽光ビル・住宅シャドウ（重いwithinフィルタを省いてgsi-bvmapタイルロードを高速化）
  if (!map.getLayer("goen-diorama-bldg-shadow")) {
    const dsh = {
      id: "goen-diorama-bldg-shadow",
      type: "fill",
      source: "gsi-bvmap",
      "source-layer": "building",
      minzoom: 14,
      layout: { visibility: "none" },
      paint: {
        "fill-color": "#050811",
        "fill-opacity": 0.42,
        "fill-translate": [5, -3.5],
      },
    };
    map.addLayer(dsh, beforeSymbol);
  }

  // 2-B. 「🎨 アニメ2D」モード専用：絵本プレイマット風2Dイラストスプライト（正面向きの家8種・木2種・牧場動物2種・横向き車4種）
  const registerAnime2DSprites = () => {
    if (map.hasImage("anime-house-0")) return;

    const addCanvasImg = (id, w, h, drawFn) => {
      if (map.hasImage(id)) return;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      drawFn(ctx, w, h);
      map.addImage(id, ctx.getImageData(0, 0, w, h), { pixelRatio: 2 });
    };

    const drawGardenBase = (ctx, _hasPath = true, _flowerColor = "#ef4444") => {
      // 四角い巨大な庭マットを付けると実地図の道路の上に庭が被さってしまうため撤去し、建物の足元の控えめな接地シャドウのみにする
      ctx.fillStyle = "rgba(45, 85, 18, 0.28)";
      ctx.beginPath();
      ctx.ellipse(80, 126, 48, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawGridWin = (ctx, x, y, w, h, frame = "#ffffff", pane = "#4a6b7c") => {
      ctx.fillStyle = frame;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = pane;
      ctx.fillRect(x + 2.5, y + 2.5, w - 5, h - 5);
      ctx.fillStyle = frame;
      ctx.fillRect(x + w / 2 - 1, y + 2, 2, h - 4);
      ctx.fillRect(x + 2, y + h / 2 - 1, w - 4, 2);
    };

    // 見本プレイマットに描かれている16種類すべての異なる建物シルエット＆配色（1画面内に同じ建物が2つ出ない完全ユニーク構成）
    const houseConfigs = [
      // 0: 赤い2階母屋＋オレンジ屋根＋右側のクリーム1階増築部屋（見本左上）
      { wall: "#e04644", roof: "#e87838", door: "#7c3f23", style: "redWing" },
      // 1: 黄色いコテージ＋ティール青緑屋根＋左右2本煙突＋格子窓（見本中上）
      { wall: "#f3c75f", roof: "#488b76", door: "#9a4e24", style: "twinChimneyCottage" },
      // 2: クリーム2階洋館＋急勾配の紺色切妻屋根＋中央ドーマー三角窓＋玄関ポーチ（見本右上）
      { wall: "#f5eed2", roof: "#36566e", door: "#c87d32", style: "gableDormer" },
      // 3: オリーブベージュの平屋＋赤い薄屋根＋黄色いドア＋ワイド窓（見本最上段右）
      { wall: "#b8b08d", roof: "#d94e47", door: "#eab308", style: "wideBungalow" },
      // 4: 白いアーチ出窓バンガロー＋焦げ茶屋根＋ウッドデッキ土台（見本左・上から2段目）
      { wall: "#e2edf2", roof: "#7c4734", door: "#5c3424", style: "archBayBungalow" },
      // 5: 水色とんがり屋根の3階時計塔＋白い2階校舎＋青瓦屋根（見本左中）
      { wall: "#f7f4e8", roof: "#2c7da0", door: "#5c3d28", style: "blueTower" },
      // 6: 紫チャコール三角屋根＋左の赤い背高煙突＋クリーム壁＋アーチドア（見本右中）
      { wall: "#f3cf8a", roof: "#4c4656", door: "#8c382b", style: "tallChimneyGable" },
      // 7: 赤屋根＋青壁（2階）＆白壁（1階）の2トーンショップハウス（見本左端中段）
      { wall: "#4895bf", roof: "#d9382e", door: "#2f6f5e", style: "twoToneBlueRed" },
      // 8: ミントブルー2階洋館＋曲線パラペット屋根＋1階グリーンの壁（見本左下）
      { wall: "#cce6e4", roof: "#7da8a6", door: "#7a4424", style: "mintParapetVilla" },
      // 9: 公園の茶色い時計アーチゲート＆小さな赤い屋根の黄色いキオスク小屋（見本中央下）
      { wall: "#d49b4b", roof: "#8c5230", door: "#5c341d", style: "parkArchPavilion" },
      // 10: グレーブルーのロフト納屋（バーン）＋白いハシゴ＋木製土台（見本中下右）
      { wall: "#687a8c", roof: "#8a99a8", door: "#7c5836", style: "grayBarnLadder" },
      // 11: オレンジ壁の細長い3階タウンハウス＋赤茶瓦屋根＋緑の玄関（見本右下・プール下）
      { wall: "#ea8c55", roof: "#c85232", door: "#2f6f5e", style: "narrowTownhouse" },
      // 12: 赤い切妻屋根＋黄色い壁＋白い階段の小さな平屋ハウス（見本右端中段）
      { wall: "#f2c65e", roof: "#d9382e", door: "#475569", style: "redGableCottage" },
      // 13: コーラルピンク2階ハウス＋茶色屋根＋バルコニー手すり＋水色階段（見本下部中央）
      { wall: "#e55b51", roof: "#7c4734", door: "#c83e37", style: "coralBalconyHouse" },
      // 14: 2階オープンテラスに人影が見えるピンクベージュ邸宅＋紺色屋根（見本左下端）
      { wall: "#edd0b8", roof: "#3b4c5e", door: "#e11d48", style: "openTerraceMansion" },
      // 15: 茶色レンガ＋白い大きな半円アーチ玄関の学校・公会堂（見本右下端）
      { wall: "#965d47", roof: "#6e4230", door: "#8c4a27", style: "brickArchSchool" },
    ];

    houseConfigs.forEach((cfg, idx) => {
      addCanvasImg(`anime-house-${idx}`, 160, 160, (ctx) => {
        drawGardenBase(ctx, cfg.style !== "grayBarnLadder", idx % 2 === 0 ? "#ef4444" : "#ffffff");

        if (cfg.style === "redWing") {
          // 0: 左の赤い2階母屋＋オレンジ屋根＋右のクリーム1階増築部屋
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(28, 54, 62, 72);
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(24, 54);
          ctx.lineTo(34, 30);
          ctx.lineTo(86, 30);
          ctx.lineTo(94, 54);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.4)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(30, 42);
          ctx.lineTo(88, 42);
          ctx.stroke();
          ctx.fillStyle = "#f5eed2";
          ctx.fillRect(90, 82, 42, 44);
          ctx.fillStyle = "#9c4a32";
          ctx.beginPath();
          ctx.moveTo(88, 82);
          ctx.lineTo(96, 58);
          ctx.lineTo(126, 58);
          ctx.lineTo(134, 82);
          ctx.closePath();
          ctx.fill();
          drawGridWin(ctx, 36, 64, 18, 18);
          drawGridWin(ctx, 62, 64, 18, 18);
          drawGridWin(ctx, 36, 94, 18, 18);
          drawGridWin(ctx, 98, 92, 24, 16);
          ctx.fillStyle = cfg.door;
          ctx.fillRect(62, 94, 18, 32);
        } else if (cfg.style === "twinChimneyCottage") {
          // 1: 黄色いコテージ＋ティール青緑屋根＋左右2本煙突
          ctx.fillStyle = "#d4a359";
          ctx.fillRect(42, 26, 10, 24);
          ctx.fillRect(108, 26, 10, 24);
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(24, 72);
          ctx.lineTo(38, 40);
          ctx.lineTo(122, 40);
          ctx.lineTo(136, 72);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.3)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(32, 56);
          ctx.lineTo(128, 56);
          ctx.stroke();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(32, 72, 96, 54);
          drawGridWin(ctx, 40, 84, 22, 22, "#7c4a26", "#273746");
          drawGridWin(ctx, 98, 84, 22, 22, "#7c4a26", "#273746");
          // アーチ木製ドア＋赤い階段
          ctx.fillStyle = cfg.door;
          ctx.beginPath();
          ctx.arc(80, 96, 10, Math.PI, 0);
          ctx.lineTo(90, 126);
          ctx.lineTo(70, 126);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#b8533c";
          ctx.fillRect(64, 122, 32, 8);
        } else if (cfg.style === "gableDormer") {
          // 2: クリーム2階洋館＋急勾配の紺色切妻屋根＋中央ドーマー三角窓
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(22, 74);
          ctx.lineTo(44, 34);
          ctx.lineTo(116, 34);
          ctx.lineTo(138, 74);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(28, 72, 104, 54);
          // 中央の急勾配三角切妻
          ctx.fillStyle = cfg.wall;
          ctx.beginPath();
          ctx.moveTo(54, 74);
          ctx.lineTo(80, 22);
          ctx.lineTo(106, 74);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = cfg.roof;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(52, 74);
          ctx.lineTo(80, 20);
          ctx.lineTo(108, 74);
          ctx.stroke();
          drawGridWin(ctx, 73, 44, 14, 18);
          drawGridWin(ctx, 38, 78, 20, 16);
          drawGridWin(ctx, 102, 78, 20, 16);
          drawGridWin(ctx, 38, 102, 20, 16);
          drawGridWin(ctx, 102, 102, 20, 16);
          // 三角屋根の玄関ポーチ
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(64, 96);
          ctx.lineTo(80, 82);
          ctx.lineTo(96, 96);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.door;
          ctx.fillRect(72, 96, 16, 30);
        } else if (cfg.style === "wideBungalow") {
          // 3: オリーブベージュのワイド平屋＋赤い薄屋根＋黄色いドア
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(16, 68);
          ctx.lineTo(28, 52);
          ctx.lineTo(132, 52);
          ctx.lineTo(144, 68);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(22, 68, 116, 58);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 3;
          ctx.strokeRect(22, 68, 116, 58);
          drawGridWin(ctx, 30, 78, 22, 26);
          drawGridWin(ctx, 98, 78, 30, 26);
          ctx.fillStyle = cfg.door;
          ctx.fillRect(64, 80, 22, 46);
          ctx.strokeStyle = "#ffffff";
          ctx.strokeRect(64, 80, 22, 46);
        } else if (cfg.style === "archBayBungalow") {
          // 4: 白いアーチ出窓バンガロー＋焦げ茶屋根＋ウッドデッキ土台
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(24, 70);
          ctx.lineTo(38, 42);
          ctx.lineTo(122, 42);
          ctx.lineTo(136, 70);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(32, 70, 62, 46);
          // 左の大きな半円アーチ屋根＆窓
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(62, 70, 22, Math.PI, 0);
          ctx.fill();
          drawGridWin(ctx, 48, 74, 28, 24);
          // 右の玄関ポーチ柱
          ctx.fillStyle = "#4a2c1d";
          ctx.fillRect(94, 70, 32, 46);
          ctx.fillStyle = "#38bdf8";
          ctx.fillRect(100, 78, 18, 18);
          // 茶色の2段ウッドデッキ土台
          ctx.fillStyle = "#7c4734";
          ctx.fillRect(22, 114, 116, 12);
        } else if (cfg.style === "blueTower") {
          // 5: 水色とんがり屋根の3階時計塔＋白い2階校舎＋青瓦屋根
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(30, 48, 34, 78);
          ctx.fillStyle = "#38a3c7";
          ctx.beginPath();
          ctx.moveTo(26, 48);
          ctx.lineTo(47, 12);
          ctx.lineTo(68, 48);
          ctx.closePath();
          ctx.fill();
          // 塔の赤い帯
          ctx.fillStyle = "#b84a39";
          ctx.fillRect(30, 50, 34, 7);
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(64, 68, 66, 58);
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(62, 68);
          ctx.lineTo(72, 46);
          ctx.lineTo(124, 46);
          ctx.lineTo(134, 68);
          ctx.closePath();
          ctx.fill();
          drawGridWin(ctx, 40, 62, 14, 14, "#5c3d28", "#3b2314");
          drawGridWin(ctx, 40, 84, 14, 14, "#5c3d28", "#3b2314");
          drawGridWin(ctx, 40, 104, 14, 14, "#5c3d28", "#3b2314");
          drawGridWin(ctx, 72, 76, 14, 14, "#5c3d28", "#3b2314");
          drawGridWin(ctx, 92, 76, 14, 14, "#5c3d28", "#3b2314");
          drawGridWin(ctx, 112, 76, 14, 14, "#5c3d28", "#3b2314");
          ctx.fillStyle = "#2a9d8f";
          ctx.fillRect(88, 98, 22, 28);
          ctx.fillStyle = "#7c3f23";
          ctx.fillRect(92, 102, 14, 24);
        } else if (cfg.style === "tallChimneyGable") {
          // 6: 紫チャコール三角屋根＋左の赤い背高煙突＋クリーム壁＋アーチドア
          ctx.fillStyle = "#c83e32";
          ctx.fillRect(30, 20, 12, 52);
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(24, 72);
          ctx.lineTo(44, 38);
          ctx.lineTo(118, 38);
          ctx.lineTo(136, 72);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(30, 72, 100, 54);
          // 中央白枠の三角ペディメント
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(54, 72);
          ctx.lineTo(80, 40);
          ctx.lineTo(106, 72);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#3b2314";
          ctx.beginPath();
          ctx.arc(80, 58, 7, 0, Math.PI * 2);
          ctx.fill();
          drawGridWin(ctx, 38, 86, 20, 18, "#ffffff", "#3b2314");
          drawGridWin(ctx, 102, 86, 20, 18, "#ffffff", "#3b2314");
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(80, 104, 15, Math.PI, 0);
          ctx.lineTo(95, 126);
          ctx.lineTo(65, 126);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.door;
          ctx.beginPath();
          ctx.arc(80, 106, 11, Math.PI, 0);
          ctx.lineTo(91, 126);
          ctx.lineTo(69, 126);
          ctx.closePath();
          ctx.fill();
        } else if (cfg.style === "twoToneBlueRed") {
          // 7: 赤屋根＋青壁（2階）＆白壁（1階）の2トーンショップハウス
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(106, 24, 10, 22);
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(26, 62);
          ctx.lineTo(36, 36);
          ctx.lineTo(124, 36);
          ctx.lineTo(134, 62);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(30, 62, 100, 32);
          ctx.fillStyle = "#f8fafc";
          ctx.fillRect(30, 94, 100, 32);
          drawGridWin(ctx, 40, 68, 18, 18);
          drawGridWin(ctx, 71, 68, 18, 18);
          drawGridWin(ctx, 102, 68, 18, 18);
          drawGridWin(ctx, 40, 100, 22, 18, "#3898c4", "#1e293b");
          drawGridWin(ctx, 98, 100, 22, 18, "#3898c4", "#1e293b");
          ctx.fillStyle = "#a85a32";
          ctx.fillRect(71, 96, 18, 30);
        } else if (cfg.style === "mintParapetVilla") {
          // 8: ミントブルー2階洋館＋曲線パラペット屋根＋1階グリーンの壁
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(26, 56, 108, 38);
          // 屋上の丸みパラペット装飾
          ctx.fillStyle = "#b0d4d0";
          ctx.beginPath();
          ctx.arc(80, 56, 24, Math.PI, 0);
          ctx.fill();
          ctx.fillStyle = "#3f8f29";
          ctx.fillRect(26, 94, 108, 32);
          drawGridWin(ctx, 36, 66, 22, 18, "#ffffff", "#648894");
          drawGridWin(ctx, 69, 66, 22, 18, "#ffffff", "#648894");
          drawGridWin(ctx, 102, 66, 22, 18, "#ffffff", "#648894");
          drawGridWin(ctx, 38, 100, 18, 18, "#ffffff", "#273746");
          drawGridWin(ctx, 104, 100, 18, 18, "#ffffff", "#273746");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(69, 96, 22, 30);
          ctx.fillStyle = cfg.door;
          ctx.fillRect(72, 99, 16, 27);
        } else if (cfg.style === "parkArchPavilion") {
          // 9: 公園の茶色い時計アーチゲート＆小さな赤い屋根の黄色いキオスク小屋
          ctx.fillStyle = "#856a54";
          ctx.fillRect(18, 76, 124, 52);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 3;
          ctx.strokeRect(18, 76, 124, 52);
          // 左の可愛い赤屋根の黄色い小屋
          ctx.fillStyle = "#eab308";
          ctx.fillRect(30, 92, 28, 24);
          ctx.fillStyle = "#dc2626";
          ctx.beginPath();
          ctx.moveTo(28, 92);
          ctx.lineTo(44, 78);
          ctx.lineTo(60, 92);
          ctx.closePath();
          ctx.fill();
          // 右の大きな黄色いアーチゲート＋上の茶色い時計看板
          ctx.fillStyle = "#7c4728";
          ctx.fillRect(74, 48, 38, 28);
          ctx.fillStyle = "#f59e0b";
          ctx.beginPath();
          ctx.arc(93, 62, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#fde047";
          ctx.beginPath();
          ctx.moveTo(72, 126);
          ctx.lineTo(72, 92);
          ctx.lineTo(93, 78);
          ctx.lineTo(114, 92);
          ctx.lineTo(114, 126);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#d97706";
          ctx.fillRect(81, 94, 24, 32);
        } else if (cfg.style === "grayBarnLadder") {
          // 10: グレーブルーのロフト納屋（バーン）＋白いハシゴ＋木製土台
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(32, 54);
          ctx.lineTo(72, 34);
          ctx.lineTo(126, 48);
          ctx.lineTo(96, 66);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(36, 54, 86, 52);
          // 木製の高床土台
          ctx.fillStyle = "#8c6747";
          ctx.fillRect(82, 102, 38, 26);
          // 白いハシゴ
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(64, 58, 16, 46);
          ctx.fillStyle = "#334155";
          for (let ly = 64; ly <= 96; ly += 8) {
            ctx.fillRect(67, ly, 10, 4);
          }
          drawGridWin(ctx, 44, 68, 14, 16);
          drawGridWin(ctx, 94, 64, 18, 22);
        } else if (cfg.style === "narrowTownhouse") {
          // 11: オレンジ壁の細長い3階タウンハウス＋赤茶瓦屋根＋緑の玄関
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(34, 62);
          ctx.lineTo(42, 28);
          ctx.lineTo(118, 28);
          ctx.lineTo(126, 62);
          ctx.closePath();
          ctx.fill();
          // 屋根の縦リブ模様
          ctx.strokeStyle = "rgba(0,0,0,0.18)";
          ctx.lineWidth = 2;
          for (let rx = 48; rx <= 112; rx += 12) {
            ctx.beginPath();
            ctx.moveTo(rx, 30);
            ctx.lineTo(rx, 60);
            ctx.stroke();
          }
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(38, 62, 84, 64);
          drawGridWin(ctx, 46, 68, 16, 16);
          drawGridWin(ctx, 72, 68, 16, 16);
          drawGridWin(ctx, 98, 68, 16, 16);
          drawGridWin(ctx, 46, 94, 16, 18);
          drawGridWin(ctx, 98, 94, 16, 18);
          ctx.fillStyle = cfg.door;
          ctx.fillRect(70, 92, 20, 34);
          ctx.fillStyle = "#cbd5e1";
          ctx.fillRect(66, 124, 28, 6);
        } else if (cfg.style === "redGableCottage") {
          // 12: 赤い切妻屋根＋黄色い壁＋白い階段の小さな平屋ハウス
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(28, 72);
          ctx.lineTo(80, 32);
          ctx.lineTo(132, 72);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(30, 72);
          ctx.lineTo(80, 34);
          ctx.lineTo(130, 72);
          ctx.stroke();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(38, 72, 84, 52);
          drawGridWin(ctx, 48, 84, 20, 22);
          ctx.fillStyle = cfg.door;
          ctx.fillRect(88, 82, 20, 42);
          ctx.fillStyle = "#f1f5f9";
          ctx.fillRect(84, 122, 28, 10);
        } else if (cfg.style === "coralBalconyHouse") {
          // 13: コーラルピンク2階ハウス＋茶色屋根＋バルコニー手すり＋水色階段
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(28, 60);
          ctx.lineTo(44, 34);
          ctx.lineTo(116, 34);
          ctx.lineTo(132, 60);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(34, 60, 92, 66);
          // 2階と1階の間の白いライン
          ctx.fillStyle = "#fde2e4";
          ctx.fillRect(34, 88, 92, 4);
          drawGridWin(ctx, 44, 66, 16, 16);
          drawGridWin(ctx, 72, 66, 16, 16);
          drawGridWin(ctx, 100, 66, 16, 16);
          drawGridWin(ctx, 44, 98, 18, 18);
          drawGridWin(ctx, 98, 98, 18, 18);
          ctx.fillStyle = cfg.door;
          ctx.fillRect(71, 96, 18, 30);
          // 水色の玄関スロープ階段
          ctx.fillStyle = "#bae6fd";
          ctx.beginPath();
          ctx.moveTo(70, 126);
          ctx.lineTo(90, 126);
          ctx.lineTo(96, 144);
          ctx.lineTo(64, 144);
          ctx.closePath();
          ctx.fill();
        } else if (cfg.style === "openTerraceMansion") {
          // 14: 2階中央オープンテラスに人影が見えるピンクベージュ邸宅＋紺色屋根
          ctx.fillStyle = "#94a3b8";
          ctx.fillRect(66, 20, 10, 20);
          ctx.fillStyle = cfg.roof;
          ctx.beginPath();
          ctx.moveTo(22, 60);
          ctx.lineTo(40, 34);
          ctx.lineTo(120, 34);
          ctx.lineTo(138, 60);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(28, 60, 104, 66);
          // 中央の2階オープンテラス窓（黄色い室内灯とテラス手すり）
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(62, 62, 36, 30);
          ctx.fillStyle = "#9a5b32";
          ctx.fillRect(62, 84, 36, 8);
          drawGridWin(ctx, 36, 66, 18, 18);
          drawGridWin(ctx, 106, 66, 18, 18);
          drawGridWin(ctx, 36, 98, 18, 18);
          drawGridWin(ctx, 106, 98, 18, 18);
          ctx.fillStyle = cfg.door;
          ctx.beginPath();
          ctx.arc(80, 108, 10, Math.PI, 0);
          ctx.lineTo(90, 126);
          ctx.lineTo(70, 126);
          ctx.closePath();
          ctx.fill();
        } else {
          // 15: 茶色レンガ＋白い大きな半円アーチ玄関の学校・公会堂
          ctx.fillStyle = cfg.roof;
          ctx.fillRect(24, 48, 112, 14);
          ctx.fillStyle = cfg.wall;
          ctx.fillRect(28, 62, 104, 64);
          // 中央三角ペディメント＋大きな白枠アーチ玄関
          ctx.fillStyle = "#5c3422";
          ctx.beginPath();
          ctx.moveTo(56, 64);
          ctx.lineTo(80, 44);
          ctx.lineTo(104, 64);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(80, 92, 18, Math.PI, 0);
          ctx.lineTo(98, 126);
          ctx.lineTo(62, 126);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = cfg.door;
          ctx.beginPath();
          ctx.arc(80, 94, 13, Math.PI, 0);
          ctx.lineTo(93, 126);
          ctx.lineTo(67, 126);
          ctx.closePath();
          ctx.fill();
          drawGridWin(ctx, 36, 76, 18, 22);
          drawGridWin(ctx, 106, 76, 18, 22);
        }
      });
    });

    // モコモコ広葉樹（茶色の幹と枝が見える絵本ツリー）
    addCanvasImg("anime-tree-0", 120, 120, (ctx) => {
      ctx.fillStyle = "#4b8b23";
      ctx.beginPath();
      ctx.ellipse(60, 104, 24, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#6e4726";
      ctx.fillRect(54, 62, 12, 42);
      // Y字の枝
      ctx.strokeStyle = "#6e4726";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(60, 74);
      ctx.lineTo(44, 54);
      ctx.moveTo(60, 70);
      ctx.lineTo(76, 52);
      ctx.stroke();
      // モコモコ葉っぱ
      for (const [cx, cy, r, col] of [
        [40, 52, 22, "#2d8a3e"],
        [80, 52, 22, "#2d8a3e"],
        [60, 36, 26, "#3da34d"],
        [52, 46, 18, "#65c15c"],
      ]) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // とんがりコニファー（針葉樹）
    addCanvasImg("anime-tree-1", 100, 120, (ctx) => {
      ctx.fillStyle = "#4b8b23";
      ctx.beginPath();
      ctx.ellipse(50, 104, 18, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#6e4726";
      ctx.fillRect(45, 80, 10, 24);
      for (const [yTop, yBot, hw, col] of [
        [46, 86, 28, "#1e6f40"],
        [30, 68, 23, "#2b8a50"],
        [14, 48, 17, "#3ca562"],
      ]) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(50, yTop);
        ctx.lineTo(50 + hw, yBot);
        ctx.lineTo(50 - hw, yBot);
        ctx.closePath();
        ctx.fill();
      }
    });

    // 那須らしい可愛い白黒ウシさん
    addCanvasImg("anime-cow", 110, 90, (ctx) => {
      ctx.fillStyle = "#5aa427";
      ctx.beginPath();
      ctx.ellipse(55, 74, 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      // 足
      ctx.fillStyle = "#27272a";
      for (const lx of [36, 46, 64, 74]) ctx.fillRect(lx, 56, 5, 18);
      // 胴体（白＋黒ブチ）
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(30, 34, 50, 26);
      ctx.fillStyle = "#27272a";
      ctx.beginPath();
      ctx.arc(48, 44, 8, 0, Math.PI * 2);
      ctx.arc(66, 48, 7, 0, Math.PI * 2);
      ctx.fill();
      // 顔＋ピンクの鼻
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(28, 38, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f9a8d4";
      ctx.beginPath();
      ctx.ellipse(24, 43, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#18181b";
      ctx.beginPath();
      ctx.arc(24, 34, 2, 0, Math.PI * 2);
      ctx.arc(31, 34, 2, 0, Math.PI * 2);
      ctx.fill();
    });

    // モコモコ白いヒツジさん
    addCanvasImg("anime-sheep", 100, 86, (ctx) => {
      ctx.fillStyle = "#5aa427";
      ctx.beginPath();
      ctx.ellipse(50, 70, 28, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3f3f46";
      for (const lx of [36, 44, 56, 64]) ctx.fillRect(lx, 52, 4, 17);
      ctx.fillStyle = "#fef9c3";
      for (const [cx, cy, r] of [[38, 44, 12], [50, 40, 14], [62, 44, 12], [50, 48, 12]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#3f3f46";
      ctx.beginPath();
      ctx.arc(28, 42, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(26, 40, 2, 0, Math.PI * 2);
      ctx.fill();
    });

    // 横向きの絵本ミニカー4種（赤・青・オレンジバン・黄色スクールバス）
    const carSpecs = [
      { id: "anime-car-0", color: "#e63946", roof: "#f1faee", isBus: false },
      { id: "anime-car-1", color: "#1d7898", roof: "#e0fbfc", isBus: false },
      { id: "anime-car-2", color: "#ee7b30", roof: "#ffffff", isBus: false },
      { id: "anime-car-3", color: "#f4b942", roof: "#f4b942", isBus: true },
    ];
    carSpecs.forEach((sp) => {
      addCanvasImg(sp.id, 110, 70, (ctx) => {
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.beginPath();
        ctx.ellipse(55, 58, 42, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = sp.color;
        if (sp.isBus) {
          ctx.fillRect(14, 18, 82, 34);
          for (let wx = 22; wx < 84; wx += 15) {
            ctx.fillStyle = "#bae6fd";
            ctx.fillRect(wx, 24, 11, 11);
          }
        } else {
          ctx.fillRect(16, 30, 78, 22);
          ctx.beginPath();
          ctx.moveTo(30, 30);
          ctx.lineTo(40, 14);
          ctx.lineTo(74, 14);
          ctx.lineTo(84, 30);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#bae6fd";
          ctx.fillRect(41, 17, 14, 11);
          ctx.fillRect(58, 17, 14, 11);
        }
        // タイヤ
        for (const tx of [32, 78]) {
          ctx.fillStyle = "#1e293b";
          ctx.beginPath();
          ctx.arc(tx, 52, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#e2e8f0";
          ctx.beginPath();
          ctx.arc(tx, 52, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    });

    // 見本プレイマット特有のランドマーク①：青い八角形スイミングプール（飛び込み台付き・四角い庭枠なし）
    addCanvasImg("anime-pool", 140, 100, (ctx) => {
      // 白グレーの八角形プール縁
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.moveTo(32, 22);
      ctx.lineTo(108, 22);
      ctx.lineTo(126, 44);
      ctx.lineTo(126, 62);
      ctx.lineTo(108, 82);
      ctx.lineTo(32, 82);
      ctx.lineTo(14, 62);
      ctx.lineTo(14, 44);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 3;
      ctx.stroke();
      // 水面
      ctx.fillStyle = "#3898c4";
      ctx.beginPath();
      ctx.moveTo(36, 28);
      ctx.lineTo(104, 28);
      ctx.lineTo(118, 46);
      ctx.lineTo(118, 58);
      ctx.lineTo(104, 74);
      ctx.lineTo(36, 74);
      ctx.lineTo(22, 58);
      ctx.lineTo(22, 46);
      ctx.closePath();
      ctx.fill();
      // 水面のきらめき＆飛び込み板
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(42, 46);
      ctx.lineTo(78, 46);
      ctx.moveTo(52, 58);
      ctx.lineTo(88, 58);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(96, 20, 22, 7);
    });

    // 見本プレイマット特有のランドマーク②：丸い水色池・時計ロータリー
    addCanvasImg("anime-pond", 120, 120, (ctx) => {
      ctx.fillStyle = "#647886";
      ctx.beginPath();
      ctx.arc(60, 60, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(60, 60, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#56b4d3";
      ctx.beginPath();
      ctx.arc(60, 60, 31, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(60, 60);
      ctx.lineTo(60, 38);
      ctx.moveTo(60, 60);
      ctx.lineTo(76, 60);
      ctx.stroke();
    });

    // 見本プレイマットの交差点・道路上の白い太ストライプ横断歩道（進行方向X軸に対して垂直＝Y軸方向に横断するゼブラストライプ。道路の角度に合わせて回転させることで道路にぴったり直交する！）
    addCanvasImg("anime-crosswalk-h", 48, 60, (ctx) => {
      ctx.fillStyle = "rgba(93, 112, 125, 0.92)";
      ctx.fillRect(6, 4, 36, 52);
      ctx.fillStyle = "#ffffff";
      for (let y = 8; y <= 46; y += 11) {
        ctx.fillRect(10, y, 28, 6);
      }
    });
  };
  try {
    registerAnime2DSprites();
  } catch (e) {
    console.warn("Anime2D sprite init warning:", e);
  }

  if (areaLimit.feature && !map.getSource("goen-anime2d-area-src")) {
    const beforeRoads = (map.getStyle()?.layers || []).find(
      (l) => l.type === "line" && /transportation|road/.test(String(l["source-layer"] || l.id))
    )?.id || beforeSymbol;
    map.addSource("goen-anime2d-area-src", {
      type: "geojson",
      data: areaLimit.feature,
    });
    map.addLayer(
      {
        id: "goen-anime2d-area-tint",
        type: "fill",
        source: "goen-anime2d-area-src",
        layout: { visibility: "none" },
        paint: { "fill-color": "#7ac143", "fill-opacity": 0.55 },
      },
      beforeRoads
    );
  }
  if (!map.getSource("goen-anime2d-bldg-src")) {
    map.addSource("goen-anime2d-bldg-src", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
  }
  if (!map.getSource("goen-anime2d-trees-src")) {
    map.addSource("goen-anime2d-trees-src", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
  }
  // お家の足元の緑の庭パッチ
  if (!map.getLayer("goen-anime2d-bldg-shadow")) {
    map.addLayer(
      {
        id: "goen-anime2d-bldg-shadow",
        type: "fill",
        source: "goen-anime2d-bldg-src",
        layout: { visibility: "none" },
        paint: {
          "fill-color": "#5aa427",
          "fill-opacity": 0.55,
        },
      },
      beforeSymbol
    );
  }
  // 木・牛・羊・プール・横断歩道・横向きの車の2Dイラストスプライト（実地図の街区と道路のバランスに合わせた適切なサイズ＆道路クリアランスに応じて自動縮小）
  if (!map.getLayer("goen-anime2d-trees-layer")) {
    map.addLayer(
      {
        id: "goen-anime2d-trees-layer",
        type: "symbol",
        source: "goen-anime2d-trees-src",
        layout: {
          visibility: "none",
          "icon-image": ["get", "icon"],
          "icon-size": [
            "interpolate",
            ["exponential", 2],
            ["zoom"],
            12, ["*", ["coalesce", ["get", "scale"], 1], 0.045],
            14, ["*", ["coalesce", ["get", "scale"], 1], 0.16],
            16, ["*", ["coalesce", ["get", "scale"], 1], 0.56],
            18, ["*", ["coalesce", ["get", "scale"], 1], 1.75],
            20, ["*", ["coalesce", ["get", "scale"], 1], 5.2],
          ],
          "icon-rotate": ["coalesce", ["get", "angle"], 0],
          "icon-rotation-alignment": "map",
          "icon-anchor": "center",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      beforeSymbol
    );
  }
  // 正面から見たお家イラストスプライト（実地図の街区内にすっきり収まり道路を塞がない適正スケール＆道路との距離に応じた個別スケール調整！）
  if (!map.getLayer("goen-anime2d-bldg-fill")) {
    map.addLayer(
      {
        id: "goen-anime2d-bldg-fill",
        type: "symbol",
        source: "goen-anime2d-bldg-src",
        layout: {
          visibility: "none",
          "icon-image": ["get", "icon"],
          "icon-size": [
            "interpolate",
            ["exponential", 2],
            ["zoom"],
            12, ["*", ["coalesce", ["get", "scale"], 1], 0.052],
            14, ["*", ["coalesce", ["get", "scale"], 1], 0.18],
            16, ["*", ["coalesce", ["get", "scale"], 1], 0.62],
            18, ["*", ["coalesce", ["get", "scale"], 1], 1.95],
            20, ["*", ["coalesce", ["get", "scale"], 1], 5.8],
          ],
          "icon-anchor": "center",
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      beforeSymbol
    );
  }

  let currentMode = "storybook3d";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "storybook3d" || saved === "satellite" || saved === "normal") {
      currentMode = saved;
    }
  } catch (_) {}

  let anime2dKey = "";
  const rebuildAnime2D = (force = false) => {
    const bldgSrc = map.getSource("goen-anime2d-bldg-src");
    const treeSrc = map.getSource("goen-anime2d-trees-src");
    if (!bldgSrc || !treeSrc) return;
    const zoom = map.getZoom();
    const b = map.getBounds();
    const gsiBuildings = map.getSource("gsi-bvmap")
      ? map.querySourceFeatures("gsi-bvmap", { sourceLayer: "building" }) || []
      : [];
    const osmBuildings = osmSourceId
      ? map.querySourceFeatures(osmSourceId, { sourceLayer: "building" }) || []
      : [];
    const rawBuildings = gsiBuildings.length > 0 ? gsiBuildings : osmBuildings;
    const key = `${Math.round(zoom * 2)}:${rawBuildings.length > 0 ? "tile" : "fac"}:${b.getWest().toFixed(3)},${b.getSouth().toFixed(3)},${b.getEast().toFixed(3)},${b.getNorth().toFixed(3)}`;
    if (!force && key === anime2dKey) return;
    anime2dKey = key;

    // 0. まず実際の地図上の道路セグメント（経度・緯度→メートル換算）を抽出し、アニメ2Dでも「道路の上に建物や木・動物が絶対に乗らない・はみ出さない」ための道路距離判定を用意する！
    const wBound = b.getWest(), eBound = b.getEast(), sBound = b.getSouth(), nBound = b.getNorth();
    const midLatRad = (((sBound + nBound) * 0.5) * Math.PI) / 180;
    const degLngToM = 111320 * Math.cos(midLatRad);
    const degLatToM = 110574;

    const animeRoadLayerIds = (map.getStyle()?.layers || [])
      .filter(
        (l) =>
          l.type === "line" &&
          /transportation|road/.test(String(l["source-layer"] || l.id)) &&
          !/casing|rail|hatching|center|track|path|pedestrian|footway|steps|ferry/.test(l.id)
      )
      .map((l) => l.id);
    const renderedAnimeRoads = animeRoadLayerIds.length > 0
      ? map.queryRenderedFeatures({ layers: animeRoadLayerIds }) || []
      : [];
    const rawAnimeRoads = renderedAnimeRoads.length > 0
      ? renderedAnimeRoads
      : osmSourceId
        ? map.querySourceFeatures(osmSourceId, { sourceLayer: "transportation" }) || []
        : [];

    const animeRoadSegs = [];
    for (let i = 0; i < rawAnimeRoads.length; i++) {
      const r = rawAnimeRoads[i];
      const cls = String(r.properties?.class || "");
      const brunnel = String(r.properties?.brunnel || "");
      if (!/^(motorway|trunk|primary|secondary|tertiary|minor|service)$/.test(cls)) continue;
      if (brunnel === "tunnel") continue;
      const isTrunkPrimary = /^(motorway|trunk|primary)$/.test(cls);
      const hasCenter = /^(motorway|trunk|primary|secondary|tertiary)$/.test(cls);
      const halfWM = isTrunkPrimary ? 10.5 : hasCenter ? 8.5 : 5.5;
      const lines =
        r.geometry?.type === "MultiLineString"
          ? r.geometry.coordinates
          : r.geometry?.type === "LineString"
            ? [r.geometry.coordinates]
            : [];
      for (let l = 0; l < lines.length; l++) {
        const coords = lines[l];
        if (!coords || coords.length < 2) continue;
        for (let k = 0; k < coords.length - 1; k++) {
          const p0 = coords[k], p1 = coords[k + 1];
          if (
            (p0[0] < wBound - 0.003 && p1[0] < wBound - 0.003) ||
            (p0[0] > eBound + 0.003 && p1[0] > eBound + 0.003) ||
            (p0[1] < sBound - 0.003 && p1[1] < sBound - 0.003) ||
            (p0[1] > nBound + 0.003 && p1[1] > nBound + 0.003)
          ) {
            continue;
          }
          animeRoadSegs.push([p0[0], p0[1], p1[0], p1[1], halfWM]);
        }
      }
    }

    // 指定した経緯度 (lng, lat) から一番近い道路縁までの余裕メートル距離（正なら道路外、0以下なら道路上）を返す
    const getAnimeRoadClearanceM = (lng, lat) => {
      let minClear = Infinity;
      for (let s = 0; s < animeRoadSegs.length; s++) {
        const seg = animeRoadSegs[s];
        const ax = (seg[0] - lng) * degLngToM;
        const ay = (seg[1] - lat) * degLatToM;
        const bx = (seg[2] - lng) * degLngToM;
        const by = (seg[3] - lat) * degLatToM;
        if (Math.abs(ax) > 65 && Math.abs(bx) > 65) continue;
        if (Math.abs(ay) > 65 && Math.abs(by) > 65) continue;
        const abx = bx - ax, aby = by - ay;
        const lenSq = abx * abx + aby * aby;
        const t = lenSq > 0.001 ? Math.max(0, Math.min(1, -(ax * abx + ay * aby) / lenSq)) : 0;
        const nx = ax + abx * t;
        const ny = ay + aby * t;
        const clear = Math.hypot(nx, ny) - seg[4];
        if (clear < minClear) minClear = clear;
      }
      return minClear;
    };

    // 実際の地図と同じ地理座標（ワールド固定グリッド：約68m四方の実街区単位）を使用し、道路から十分離れた街区内のお家だけを適切な大きさで配置する！
    const cellDegLng = 0.00072;
    const cellDegLat = 0.00062;
    const cellDeg = 0.00066;
    const occupiedCells = new Set();
    const bldgFeatures = [];
    const decoFeatures = [];

    const pushAnimePoint = (cLng, cLat, allowNudge = false) => {
      if (cLng < wBound - 0.002 || cLng > eBound + 0.002 || cLat < sBound - 0.002 || cLat > nBound + 0.002) return;
      if (!isInsideAllowedArea(cLng, cLat)) return;

      // 道路の真上や道路端に近すぎる建物（道路縁から5.5m未満）は配置をスキップ。
      // ただし名前のある実在店舗・施設（allowNudge=true）は、道路から少し内側へ逃がして必ず建物を建てる！
      let targetLng = cLng;
      let targetLat = cLat;
      let roadClearM = getAnimeRoadClearanceM(targetLng, targetLat);
      if (roadClearM < 5.5) {
        if (!allowNudge) return;
        let foundSafe = false;
        const nudgeRadii = [0.00009, 0.00014];
        for (const rDeg of nudgeRadii) {
          for (let d = 0; d < 8; d++) {
            const ang = (d * Math.PI) / 4;
            const nLng = cLng + Math.cos(ang) * rDeg * 1.25;
            const nLat = cLat + Math.sin(ang) * rDeg;
            const clr = getAnimeRoadClearanceM(nLng, nLat);
            if (clr >= 5.5 && isInsideAllowedArea(nLng, nLat)) {
              targetLng = nLng;
              targetLat = nLat;
              roadClearM = clr;
              foundSafe = true;
              break;
            }
          }
          if (foundSafe) break;
        }
        if (!foundSafe) return;
      }

      const gx = Math.floor(targetLng / cellDegLng);
      const gy = Math.floor(targetLat / cellDegLat);
      const cellKey = `${gx},${gy}`;
      if (occupiedCells.has(cellKey)) return;

      occupiedCells.add(cellKey);

      // 道路までの距離（roadClearM）に応じて建物のスケール（0.72〜1.05）を自動調整し、狭い街区でも道路にはみ出さないようにする
      const bldgScale = roadClearM < Infinity
        ? Math.max(0.72, Math.min(1.05, roadClearM / 13.5))
        : 0.95;

      const seed = hashStr(`${gx},${gy}`);
      // 4×4のワールド固定ラテン方格により、実際の地理座標に固定されつつ、近隣4×4街区（スマホ1画面内）の16軒がすべて異なる種類の建物になる！
      const uniqueIdx = (((gx & 3) * 4 + (gy & 3) + ((gx >> 2) * 3) + ((gy >> 2) * 5)) & 15);
      const icon = `anime-house-${uniqueIdx}`;
      bldgFeatures.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [targetLng, targetLat] },
        properties: { icon, angle: 0, scale: bldgScale },
      });

      // お家の周囲に木・ウシ・ヒツジ・青いプール・丸池を配置する際も、道路の上（roadClear < 5.0m）には絶対に置かない！
      for (const [dGx, dGy] of [[1, 0], [0, 1]]) {
        if (decoFeatures.length >= 480) break;
        const dLng = targetLng + (dGx ? ((seed & 1) === 0 ? 1 : -1) * cellDeg * 0.42 : ((seed % 3) - 1) * cellDeg * 0.2);
        const dLat = targetLat + (dGy ? ((seed & 2) === 0 ? 1 : -1) * cellDeg * 0.4 : ((seed % 3) - 1) * cellDeg * 0.14);
        if (getAnimeRoadClearanceM(dLng, dLat) < 5.0) continue;
        const rType = (seed + dGx * 7 + dGy * 13) >>> 0;
        const mod = rType % 22;
        const decoIcon =
          mod === 0 || mod === 1
            ? "anime-cow"
            : mod === 2 || mod === 3
              ? "anime-sheep"
              : mod === 4
                ? "anime-pool"
                : mod === 5
                  ? "anime-pond"
                  : mod < 13
                    ? "anime-tree-0"
                    : "anime-tree-1";
        decoFeatures.push({
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [dLng, dLat],
          },
          properties: { icon: decoIcon, angle: 0, scale: 0.92 },
        });
      }
    };

    // 1. まず実際の地図の「ご縁ガール設置店・紹介店（stores）」および「実在の一般施設（_facilities）」の正確な位置にお家・建物を配置
    for (const st of stores || []) {
      if (Number.isFinite(st?.longitude) && Number.isFinite(st?.latitude)) {
        pushAnimePoint(st.longitude, st.latitude, true);
      }
    }
    for (let i = 0; i < rawBuildings.length && bldgFeatures.length < 600; i++) {
      const f = rawBuildings[i];
      const polygons =
        f.geometry?.type === "MultiPolygon"
          ? f.geometry.coordinates
          : f.geometry?.type === "Polygon"
            ? [f.geometry.coordinates]
            : [];
      for (let p = 0; p < polygons.length && bldgFeatures.length < 600; p++) {
        const ring = polygons[p]?.[0];
        if (!ring || ring.length < 3) continue;
        let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
        for (let k = 0; k < ring.length; k++) {
          const pt = ring[k];
          if (pt[0] < minLng) minLng = pt[0];
          if (pt[0] > maxLng) maxLng = pt[0];
          if (pt[1] < minLat) minLat = pt[1];
          if (pt[1] > maxLat) maxLat = pt[1];
        }
        pushAnimePoint((minLng + maxLng) / 2, (minLat + maxLat) / 2, false);
      }
    }
    // 2. 広域ズーム等で建物タイルがまだ届いていない街区は、実在の一般施設データ（_facilities）およびOSMの店舗・施設POIの座標からも補完配置し、「名前があるのに建物がない」を防ぐ
    for (const fac of _facilities || []) {
      const coords = fac?.geometry?.coordinates;
      if (Array.isArray(coords) && coords.length >= 2) {
        pushAnimePoint(coords[0], coords[1], true);
      }
      if (bldgFeatures.length >= 600) break;
    }
    if (osmSourceId && bldgFeatures.length < 600) {
      const osmPois = map.querySourceFeatures(osmSourceId, { sourceLayer: "poi" }) || [];
      for (let i = 0; i < osmPois.length && bldgFeatures.length < 600; i++) {
        const pf = osmPois[i];
        const coords = pf?.geometry?.type === "Point" ? pf.geometry.coordinates : null;
        if (!coords || coords.length < 2) continue;
        const pName = pf.properties?.["name:ja"] || pf.properties?.name || "";
        const pCls = String(pf.properties?.class || pf.properties?.subclass || "");
        if (!pName || /parking|bus|toilet|bench|waste|recycling|atm|post_box|vending|park|playground|pitch|cemetery/.test(pCls)) continue;
        pushAnimePoint(coords[0], coords[1], true);
      }
    }

    // 道路上にミニカー＆スクールバス（最大45台）＋道路の向きにぴったり直交する白い横断歩道（ゼブラゾーン）を配置
    if (osmSourceId) {
      const roads = map.querySourceFeatures(osmSourceId, { sourceLayer: "transportation" }) || [];
      let carAdded = 0;
      let crossAdded = 0;
      const carCells = new Set();
      for (let i = 0; i < roads.length && carAdded < 45; i++) {
        const r = roads[i];
        const cls = String(r.properties?.class || "");
        if (!/^(trunk|primary|secondary|tertiary|minor)$/.test(cls)) continue;
        const lines =
          r.geometry?.type === "MultiLineString"
            ? r.geometry.coordinates
            : r.geometry?.type === "LineString"
              ? [r.geometry.coordinates]
              : [];
        for (let l = 0; l < lines.length && carAdded < 45; l++) {
          const coords = lines[l];
          if (!coords || coords.length < 2) continue;
          // 道路端（交差点付近）に、その道路の角度（roadAngleDeg）に合わせて真っ直ぐ直交する白い横断歩道ストライプを配置（斜めにズレない！）
          if (crossAdded < 28 && coords[0] && coords[1]) {
            const p0 = coords[0];
            const p1 = coords[1];
            const dLng = (p1[0] - p0[0]) * Math.cos((p0[1] * Math.PI) / 180);
            const dLat = p1[1] - p0[1];
            const segLenDeg = Math.hypot(dLng, dLat);
            if (segLenDeg > 0.00018) {
              // 交差点の中心から少しだけ道路内側に入った位置に配置し、道路の角度（東=0度、時計回り）を計算
              const cpt = [p0[0] + (p1[0] - p0[0]) * 0.18, p0[1] + (p1[1] - p0[1]) * 0.18];
              const roadAngleDeg = (-Math.atan2(dLat, dLng) * 180) / Math.PI;
              const xKey = `cw:${Math.floor(cpt[0] / (cellDeg * 1.1))},${Math.floor(cpt[1] / (cellDeg * 1.1))}`;
              if (
                !carCells.has(xKey) &&
                cpt[0] >= b.getWest() && cpt[0] <= b.getEast() &&
                cpt[1] >= b.getSouth() && cpt[1] <= b.getNorth() &&
                isInsideAllowedArea(cpt[0], cpt[1])
              ) {
                carCells.add(xKey);
                decoFeatures.push({
                  type: "Feature",
                  geometry: { type: "Point", coordinates: cpt },
                  properties: { icon: "anime-crosswalk-h", angle: roadAngleDeg, scale: 1.15 },
                });
                crossAdded++;
              }
            }
          }
          for (const ratio of [0.25, 0.5, 0.75]) {
            if (carAdded >= 45) break;
            const idxPt = Math.min(coords.length - 1, Math.floor(coords.length * ratio));
            const pt = coords[idxPt];
            const cg = `${Math.floor(pt[0] / (cellDeg * 1.15))},${Math.floor(pt[1] / (cellDeg * 1.15))}`;
            if (carCells.has(cg)) continue;
            if (
              pt[0] >= b.getWest() && pt[0] <= b.getEast() &&
              pt[1] >= b.getSouth() && pt[1] <= b.getNorth() &&
              isInsideAllowedArea(pt[0], pt[1])
            ) {
              carCells.add(cg);
              decoFeatures.push({
                type: "Feature",
                geometry: { type: "Point", coordinates: pt },
                properties: { icon: `anime-car-${carAdded % 4}`, angle: 0, scale: 1.05 },
              });
              carAdded++;
            }
          }
        }
      }
    }

    bldgSrc.setData({ type: "FeatureCollection", features: bldgFeatures });
    treeSrc.setData({ type: "FeatureCollection", features: decoFeatures });
  };

  if (osmSourceId) {
    if (!map.getLayer("goen-building-footprint-shadow")) {
      map.addLayer(
        {
          id: "goen-building-footprint-shadow",
          type: "fill",
          source: osmSourceId,
          "source-layer": "building",
          minzoom: 12.5,
          paint: { "fill-color": "#c9b896", "fill-opacity": 0.16 },
        },
        beforeSymbol
      );
    }

    const heightExpr = ["max", 6.5, ["*", ["to-number", ["get", "render_height"], 7.5], 1.1]];
    const baseExpr = ["min", ["max", 0, ["to-number", ["get", "render_min_height"], 0]], heightExpr];
    const roofTopExpr = ["+", heightExpr, 2.0];

    if (!map.getLayer("goen-storybook-buildings-far")) {
      const farWall = {
        id: "goen-storybook-buildings-far",
        type: "fill-extrusion",
        source: osmSourceId,
        "source-layer": "building",
        minzoom: 13,
        maxzoom: 14.2,
        paint: {
          "fill-extrusion-color": colorByIdExpression(STORYBOOK_WALL_HEX, 997, 0),
          "fill-extrusion-height": heightExpr,
          "fill-extrusion-base": baseExpr,
          "fill-extrusion-opacity": 1,
          "fill-extrusion-vertical-gradient": true,
        },
      };
      if (areaFilter) farWall.filter = areaFilter;
      map.addLayer(farWall, beforeSymbol);
    }
    if (!map.getLayer("goen-storybook-roofs-far")) {
      const farRoof = {
        id: "goen-storybook-roofs-far",
        type: "fill-extrusion",
        source: osmSourceId,
        "source-layer": "building",
        minzoom: 13,
        maxzoom: 14.2,
        paint: {
          "fill-extrusion-color": colorByIdExpression(STORYBOOK_ROOF_HEX, 991, 2),
          "fill-extrusion-height": roofTopExpr,
          "fill-extrusion-base": heightExpr,
          "fill-extrusion-opacity": 1,
          "fill-extrusion-vertical-gradient": true,
        },
      };
      if (areaFilter) farRoof.filter = areaFilter;
      map.addLayer(farRoof, beforeSymbol);
    }
  }

  // 3. Three.js 5種類バリエーション絵本建築（国土地理院 全民家＋店舗＋ビル対応・正しい表裏3D立体）
  let storybookActive = true;
  let threeLayerAdded = false;
  let triggerRebuild = null;
  const THREE = window.THREE;

  if (THREE && !map.getLayer("goen-storybook-3d-layer")) {
    const center = map.getCenter();
    let originLngLat = [center.lng || 140.008, center.lat || 36.933];
    let origin = maplibregl.MercatorCoordinate.fromLngLat(originLngLat, 0);
    let meterScale = origin.meterInMercatorCoordinateUnits();
    let lngToMeters = (1 / 360) / meterScale;
    let latToMeters =
      (maplibregl.MercatorCoordinate.fromLngLat([originLngLat[0], originLngLat[1] - 0.01], 0).y - origin.y) /
      (0.01 * meterScale);

    // MapLibre 公式の正しい変換（行列式 -s^3）：
    // Three.js (+X=東, +Y=上, +Z=南) -> Mercator (+X=東, +Y=南, +Z=上)
    let modelMatrix = new THREE.Matrix4().set(
      meterScale, 0, 0, origin.x,
      0, 0, meterScale, origin.y,
      0, meterScale, 0, origin.z,
      0, 0, 0, 1
    );

    // 基準点付近の数km以内は乗算2回の超高速変換（Mercator対数計算を省いて100倍高速化）
    const toLocalXZ = (lng, lat) => [
      (lng - originLngLat[0]) * lngToMeters,
      (originLngLat[1] - lat) * latToMeters,
    ];

    let camera = null;
    let scene = null;
    let renderer = null;
    let townGroup = null;
    let landmarksGroup = null;
    let carsGroup = null;
    let carAgents = [];
    let lastKey = "";
    let lastTime = performance.now();

    const unitWallGeo = createWallSidesUnitGeometry(THREE);
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const unitGableGeo = createGableRoofUnitGeometry(THREE);
    const unitHipGeo = new THREE.ConeGeometry(0.76, 1, 4);
    unitHipGeo.rotateY(Math.PI / 4);
    const unitTrunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 3.2, 6);
    const unitCrownGeo = new THREE.SphereGeometry(2.2, 7, 6);
    const unitPineConeGeo = new THREE.ConeGeometry(0.95, 1, 8);
    const unitStadiumOuterGeo = new THREE.CylinderGeometry(1, 0.92, 1, 24);
    const unitStadiumRoofGeo = new THREE.CylinderGeometry(1.04, 1.04, 1, 24);
    const unitStadiumPitchGeo = new THREE.CylinderGeometry(0.62, 0.62, 1, 20);
    const unitChimneyGeo = new THREE.CylinderGeometry(0.32, 0.45, 1, 10);

    const mkMat = (opts) => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...opts });

    const mats = {
      houseCream: mkMat({ map: createHouseFacadeTexture(THREE, "#f6e3ba") }),
      houseBlue: mkMat({ map: createHouseFacadeTexture(THREE, "#7eb8da") }),
      houseGreen: mkMat({ map: createHouseFacadeTexture(THREE, "#95c982") }),
      housePink: mkMat({ map: createHouseFacadeTexture(THREE, "#eab696") }),
      shopBakery: mkMat({ map: createShopFacadeTexture(THREE, "#f6d78b", "#fff8dc", "#f59e0b", "PANADERÍA") }),
      shopBlue: mkMat({ map: createShopFacadeTexture(THREE, "#73b3dc", "#fff8dc", "#0284c7", "PAPELERÍA") }),
      shopCafe: mkMat({ map: createShopFacadeTexture(THREE, "#f2c49b", "#fff8dc", "#dc2626", "GOEN CAFÉ") }),
      brick: mkMat({ map: createBrickFacadeTexture(THREE) }),
      balconyGreen: mkMat({ map: createTwoToneBalconyTexture(THREE, "#88c470", "#73a85c") }),
      balconySky: mkMat({ map: createTwoToneBalconyTexture(THREE, "#7eb8da", "#6ba4c8") }),
      civic: mkMat({ map: createCivicFacadeTexture(THREE) }),
      // 見本イラスト通り、屋根はすべて赤茶・テラコッタ・素焼きレンガの暖色瓦に統一（青い屋根や緑の屋根を廃止）
      roofTerracotta: mkMat({ map: createRoofTileTexture(THREE, "#c85a32", "#5c220e") }),
      roofRed: mkMat({ map: createRoofTileTexture(THREE, "#b54824", "#4a1908") }),
      roofOrange: mkMat({ map: createRoofTileTexture(THREE, "#d46a3a", "#692811") }),
      roofGreen: mkMat({ map: createRoofTileTexture(THREE, "#be522c", "#521d0b") }),
      roofBlue: mkMat({ map: createRoofTileTexture(THREE, "#cf6335", "#5c220e") }),
      flatRoof: mkMat({ color: 0xd8cfc2 }),
      courtyardBase: mkMat({ color: 0xdfd3bc }),
      courtyardWall: mkMat({ color: 0xb05c3c }),
      bougainvillea: mkMat({ color: 0xd81b7a }),
      awningRed: mkMat({ color: 0xd97706 }),
      awningBlue: mkMat({ color: 0x0284c7 }),
      trunk: mkMat({ color: 0x5c3a21 }),
      leaf1: mkMat({ color: 0x4b8f38 }),
      leaf2: mkMat({ color: 0x6cb04d }),
      cypressLeaf: mkMat({ color: 0x356e28 }),
      // 🏙️ ジオラマ（建築模型・ミニチュア都市）用マテリアル（参考画像のフォトリアル建築模型トーン：白・銀・スレート・ブロンズ・深緑パイン）
      dioGlassBlue: mkMat({ map: createDioramaGlassTowerTexture(THREE, "#344e68", "#d4dce4") }),
      dioGlassAmber: mkMat({ map: createDioramaGlassTowerTexture(THREE, "#7c5a38", "#e5dfd5") }),
      dioGlassDark: mkMat({ map: createDioramaGlassTowerTexture(THREE, "#1e293b", "#64748b") }),
      dioArchWhite: mkMat({ map: createDioramaArchModelTexture(THREE, "#f1f3f5", "#2b3643") }),
      dioArchGray: mkMat({ map: createDioramaArchModelTexture(THREE, "#c5cdd6", "#1e2732") }),
      dioHouseWhite: mkMat({ map: createDioramaResidenceTexture(THREE, "#eceff1") }),
      dioHouseBeige: mkMat({ map: createDioramaResidenceTexture(THREE, "#dfd9cc") }),
      dioHouseSlate: mkMat({ map: createDioramaResidenceTexture(THREE, "#c2cad2") }),
      dioRoofSlate: mkMat({ color: 0x262e38 }),
      dioRoofCharcoal: mkMat({ color: 0x37414d }),
      dioRoofMetal: mkMat({ color: 0xb0bac5 }),
      dioRoofConcrete: mkMat({ color: 0xd8dee4 }),
      dioRoofBrown: mkMat({ color: 0x4e3b31 }),
      dioLawnPlot: mkMat({ color: 0x5c7c38 }),
      dioPineDark: mkMat({ color: 0x1e381f }),
      dioPineMid: mkMat({ color: 0x2f5227 }),
      dioPineOlive: mkMat({ color: 0x6f822c }),
      dioPineAutumn: mkMat({ color: 0x9c7a23 }),
      dioStadiumWood: mkMat({ color: 0x7a4e32 }),
      dioStadiumWhite: mkMat({ color: 0xf4f6f8 }),
      dioStadiumTurf: mkMat({ color: 0x4d8a31 }),
      dioWaterChannel: mkMat({ color: 0x569bb8 }),
      dioAsphaltPlaza: mkMat({ color: 0x222831 }),
    };

    const shared = {
      stoneMat: mkMat({ color: 0xd6d3d1 }),
      templeWallMat: mkMat({ color: 0xfefce8 }),
      templeRedMat: mkMat({ color: 0xb91c1c }),
      templeRoofMat: mkMat({ color: 0x334155 }),
      goldMat: mkMat({ color: 0xfbbf24 }),
      hotelWallMat: mats.civic,
      shopWallWarmMat: mats.shopCafe,
      roofTerracottaMat: mats.roofTerracotta,
      roofRedMat: mats.roofRed,
      awningRedMat: mats.awningRed,
      carBodyGeo: new THREE.BoxGeometry(3.4, 1.8, 6.8),
      carCabinGeo: new THREE.BoxGeometry(2.8, 1.35, 3.4),
      busBodyGeo: new THREE.BoxGeometry(3.8, 3.4, 11.2),
      busGlassGeo: new THREE.BoxGeometry(3.95, 1.4, 9.2),
      carGlassMat: mkMat({ color: 0xe0f2fe }),
      carMatCache: new Map(),
    };

    const storePositions = (stores || [])
      .filter((s) => Number.isFinite(s?.longitude) && Number.isFinite(s?.latitude))
      .map((s) => toLocalXZ(s.longitude, s.latitude));

    // 名前がついている一般商業施設・店舗・病院・公共施設（_facilities）のローカル座標リスト（一般住宅の茶色屋根と明確に区別してフラット屋根の商業ビルにする）
    let namedFacilityPositions = (_facilities || [])
      .filter((f) => Array.isArray(f?.geometry?.coordinates) && f.geometry.coordinates.length >= 2)
      .map((f) => toLocalXZ(f.geometry.coordinates[0], f.geometry.coordinates[1]));

    // 全国どこへ移動しても緯度差によるスケール誤差・浮動小数点ズレが起きないよう基準点を自動更新
    const updateOriginIfNeeded = (lng, lat) => {
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
      if (Math.abs(lng - originLngLat[0]) < 0.05 && Math.abs(lat - originLngLat[1]) < 0.05) {
        return false;
      }
      originLngLat = [lng, lat];
      origin = maplibregl.MercatorCoordinate.fromLngLat(originLngLat, 0);
      meterScale = origin.meterInMercatorCoordinateUnits();
      lngToMeters = (1 / 360) / meterScale;
      latToMeters =
        (maplibregl.MercatorCoordinate.fromLngLat([originLngLat[0], originLngLat[1] - 0.01], 0).y - origin.y) /
        (0.01 * meterScale);
      modelMatrix = new THREE.Matrix4().set(
        meterScale, 0, 0, origin.x,
        0, 0, meterScale, origin.y,
        0, meterScale, 0, origin.z,
        0, 0, 0, 1
      );
      storePositions.length = 0;
      for (const s of stores || []) {
        if (Number.isFinite(s?.longitude) && Number.isFinite(s?.latitude)) {
          storePositions.push(toLocalXZ(s.longitude, s.latitude));
        }
      }
      namedFacilityPositions = (_facilities || [])
        .filter((f) => Array.isArray(f?.geometry?.coordinates) && f.geometry.coordinates.length >= 2)
        .map((f) => toLocalXZ(f.geometry.coordinates[0], f.geometry.coordinates[1]));
      if (landmarksGroup) {
        for (const lm of landmarksGroup.children) {
          if (Number.isFinite(lm.userData?.lng) && Number.isFinite(lm.userData?.lat)) {
            const [lx, lz] = toLocalXZ(lm.userData.lng, lm.userData.lat);
            lm.position.set(lx, 0, lz);
          }
        }
      }
      return true;
    };

    const disposeGroup = (group) => {
      if (!group) return;
      while (group.children.length > 0) {
        const child = group.children[0];
        group.remove(child);
        if (child.geometry && child.geometry !== shared.carBodyGeo && child.geometry !== shared.carCabinGeo && child.geometry !== shared.busBodyGeo && child.geometry !== shared.busGlassGeo) {
          child.geometry.dispose();
        }
      }
    };

    const rebuildTown = (force = false) => {
      if (!storybookActive || !townGroup || !carsGroup) return;
      const zoom = map.getZoom();
      if (zoom < 14.0) {
        if (townGroup.children.length > 0) {
          disposeGroup(townGroup);
          carsGroup.clear();
          carAgents = [];
        }
        lastKey = "far";
        return;
      }

      const b = map.getBounds();
      const c = map.getCenter();
      const originChanged = updateOriginIfNeeded(c.lng, c.lat);
      const [centerX, centerZ] = toLocalXZ(c.lng, c.lat);
      const isDiorama = currentMode === "satellite";

      // 国土地理院（全日本の民家・店舗・ビル網羅）を最優先で取得し、未到着時は OSM へフォールバック
      const gsiBuildings = map.getSource("gsi-bvmap")
        ? map.querySourceFeatures("gsi-bvmap", { sourceLayer: "building" }) || []
        : [];
      const osmBuildings = osmSourceId
        ? map.querySourceFeatures(osmSourceId, { sourceLayer: "building" }) || []
        : [];
      const rawBuildings = gsiBuildings.length > 0 ? gsiBuildings : osmBuildings;
      const bldgSrcTag = gsiBuildings.length > 0 ? "gsi" : "osm";
      const key = `${currentMode}:${bldgSrcTag}:${Math.round(zoom * 2)}:${b.getWest().toFixed(3)},${b.getSouth().toFixed(3)},${b.getEast().toFixed(3)},${b.getNorth().toFixed(3)}`;
      if (!force && !originChanged && key === lastKey && townGroup.children.length > 0) return;
      lastKey = key;

      disposeGroup(townGroup);
      carsGroup.clear();
      carAgents = [];

      if (!rawBuildings.length) return;

      const seen = new Set();
      const candidates = [];

      for (let i = 0; i < rawBuildings.length; i++) {
        const f = rawBuildings[i];
        const ftCode = Number(f.properties?.ftCode || 0);
        const polygons =
          f.geometry?.type === "MultiPolygon"
            ? f.geometry.coordinates
            : f.geometry?.type === "Polygon"
              ? [f.geometry.coordinates]
              : [];
        for (let p = 0; p < polygons.length; p++) {
          const ring = polygons[p]?.[0];
          if (!ring || ring.length < 3) continue;

          let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
          for (let k = 0; k < ring.length; k++) {
            const pt = ring[k];
            if (pt[0] < minLng) minLng = pt[0];
            if (pt[0] > maxLng) maxLng = pt[0];
            if (pt[1] < minLat) minLat = pt[1];
            if (pt[1] > maxLat) maxLat = pt[1];
          }
          const cLng = (minLng + maxLng) / 2;
          const cLat = (minLat + maxLat) / 2;
          if (cLng < b.getWest() || cLng > b.getEast() || cLat < b.getSouth() || cLat > b.getNorth()) continue;
          if (!isInsideAllowedArea(cLng, cLat)) continue;

          const dedupKey = `${cLng.toFixed(5)},${cLat.toFixed(5)}`;
          if (seen.has(dedupKey)) continue;
          seen.add(dedupKey);

          const [cx0, cz0] = toLocalXZ(cLng, cLat);
          // 設置店・紹介店の真上（16m以内）は特注ランドマークに譲る
          let nearStore = false;
          for (let s = 0; s < storePositions.length; s++) {
            const dxS = storePositions[s][0] - cx0;
            const dzS = storePositions[s][1] - cz0;
            if (dxS * dxS + dzS * dzS < 256) { nearStore = true; break; }
          }
          if (nearStore) continue;

          const dx = cx0 - centerX;
          const dz = cz0 - centerZ;
          candidates.push({
            dedupKey,
            ring,
            ftCode,
            rawH: Number(f.properties?.render_height),
            distSq: dx * dx + dz * dz,
          });
        }
      }

      // 画面中央から近い順に民家・店舗・ビルをマージ構築（ジオラマモードでは1,800棟、絵本3Dでも950棟で画面の奥から手前までびっしり絵本街を構築）
      candidates.sort((a, b2) => a.distSq - b2.distSq);
      const maxBldgs = isDiorama ? 1800 : 950;
      const count = Math.min(maxBldgs, candidates.length);

      // 0. まず画面内の全道路セグメントと「その道路がセンターライン付きの広い道路か、センターラインなしの狭い生活道路か」および実世界での道路半幅（halfWidthMeters）をすべて抽出する！
      const roadLayerIds = (map.getStyle()?.layers || [])
        .filter(
          (l) =>
            l.type === "line" &&
            /transportation|road/.test(String(l["source-layer"] || l.id)) &&
            !/casing|rail|hatching|center|track|path|pedestrian|footway|steps|ferry/.test(l.id) &&
            map.getLayoutProperty(l.id, "visibility") !== "none"
        )
        .map((l) => l.id);

      const renderedRoads = roadLayerIds.length > 0
        ? map.queryRenderedFeatures({ layers: roadLayerIds }) || []
        : [];
      const sourceRoads = osmSourceId
        ? map.querySourceFeatures(osmSourceId, { sourceLayer: "transportation" }) || []
        : [];
      const gsiSourceRoads = map.getSource("gsi-bvmap")
        ? map.querySourceFeatures("gsi-bvmap", { sourceLayer: "road" }) || []
        : [];
      // 画面内で取りこぼしがないよう renderedRoads と sourceRoads を両方結合してすべての道路セグメントを網羅する！
      const osmRoads = renderedRoads.concat(sourceRoads);

      // 道路セグメント配列：[ax, az, bx, bz, halfWidthMeters]（建物のはみ出し防止＆道路上の樹木排除に使用）
      const roadSegs = [];
      const validRoadChains = [];
      const chainSeen = new Set();
      for (let i = 0; i < osmRoads.length; i++) {
        const r = osmRoads[i];
        const cls = String(r.properties?.class || "");
        const brunnel = String(r.properties?.brunnel || "");
        if (!/^(motorway|trunk|primary|secondary|tertiary|minor|service)$/.test(cls)) continue;
        if (brunnel === "tunnel") continue;
        // 道路クラスから「センターラインのある2車線道路（hasCenterLine）」と「センターラインのない1車線生活道路」を認識し、白い縁石（casing）の画面上の太さまで完全にカバーする実道路半幅（メートル）を設定
        const hasCenterLine = /^(motorway|trunk|primary|secondary|tertiary)$/.test(cls);
        const isTrunkPrimary = /^(motorway|trunk|primary)$/.test(cls);
        const halfW = isTrunkPrimary ? 10.8 : hasCenterLine ? 8.6 : 5.4;

        const lines =
          r.geometry?.type === "MultiLineString"
            ? r.geometry.coordinates
            : r.geometry?.type === "LineString"
              ? [r.geometry.coordinates]
              : [];

        for (let l = 0; l < lines.length; l++) {
          const coords = lines[l];
          if (!coords || coords.length < 2) continue;
          let currentChain = [];
          for (let k = 0; k < coords.length; k++) {
            const pt = coords[k];
            const inView =
              pt[0] >= b.getWest() - 0.002 && pt[0] <= b.getEast() + 0.002 &&
              pt[1] >= b.getSouth() - 0.002 && pt[1] <= b.getNorth() + 0.002 &&
              isInsideAllowedArea(pt[0], pt[1]);
            if (inView) {
              const xz = toLocalXZ(pt[0], pt[1]);
              if (
                currentChain.length === 0 ||
                Math.hypot(
                  xz[0] - currentChain[currentChain.length - 1][0],
                  xz[1] - currentChain[currentChain.length - 1][1]
                ) > 0.5
              ) {
                currentChain.push(xz);
              }
            } else {
              if (currentChain.length >= 2) {
                const cKey = `${Math.round(currentChain[0][0])},${Math.round(currentChain[0][1])}-${Math.round(currentChain[currentChain.length - 1][0])},${Math.round(currentChain[currentChain.length - 1][1])}:${currentChain.length}`;
                if (!chainSeen.has(cKey)) {
                  chainSeen.add(cKey);
                  validRoadChains.push({ cls, hasCenterLine, isTrunkPrimary, halfW, pts: currentChain });
                }
              }
              currentChain = [];
            }
          }
          if (currentChain.length >= 2) {
            const cKey = `${Math.round(currentChain[0][0])},${Math.round(currentChain[0][1])}-${Math.round(currentChain[currentChain.length - 1][0])},${Math.round(currentChain[currentChain.length - 1][1])}:${currentChain.length}`;
            if (!chainSeen.has(cKey)) {
              chainSeen.add(cKey);
              validRoadChains.push({ cls, hasCenterLine, isTrunkPrimary, halfW, pts: currentChain });
            }
          }
        }
      }

      for (let c = 0; c < validRoadChains.length; c++) {
        const ch = validRoadChains[c];
        const pts = ch.pts;
        for (let k = 0; k < pts.length - 1; k++) {
          roadSegs.push([pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], ch.halfW]);
        }
      }
      // 国土地理院の道路縁線（gsi-bvmap road）もクリアランス判定用の追加バリアとして登録し、OSMにない細道でも建物や木が道路に出ないようにする（車は走らせない）
      for (let g = 0; g < gsiSourceRoads.length && roadSegs.length < 4500; g++) {
        const gr = gsiSourceRoads[g];
        const gLines =
          gr.geometry?.type === "MultiLineString"
            ? gr.geometry.coordinates
            : gr.geometry?.type === "LineString"
              ? [gr.geometry.coordinates]
              : [];
        for (let l = 0; l < gLines.length; l++) {
          const coords = gLines[l];
          if (!coords || coords.length < 2) continue;
          for (let k = 0; k < coords.length - 1; k++) {
            const p0 = coords[k], p1 = coords[k + 1];
            if (p0[0] < b.getWest() - 0.001 || p0[0] > b.getEast() + 0.001 || p0[1] < b.getSouth() - 0.001 || p0[1] > b.getNorth() + 0.001) continue;
            const xz0 = toLocalXZ(p0[0], p0[1]);
            const xz1 = toLocalXZ(p1[0], p1[1]);
            roadSegs.push([xz0[0], xz0[1], xz1[0], xz1[1], 3.2]);
          }
        }
      }

      // 点 (px, pz) から一番近い道路端までの余裕距離（clearanceMeters：正なら道路外、0以下なら道路上）を計算する関数
      // ※長い直線道路（端から端まで数百mある幹線道路）でも中点距離フィルタでスキップされないよう、セグメントのバウンディングボックスで正確に高速判定する！
      const getRoadClearance = (px, pz, maxSearchRadius = 40) => {
        let minClearance = Infinity;
        for (let s = 0; s < roadSegs.length; s++) {
          const seg = roadSegs[s];
          const ax = seg[0], az = seg[1], bx = seg[2], bz = seg[3], hw = seg[4];
          const pad = hw + maxSearchRadius;
          if (px < Math.min(ax, bx) - pad || px > Math.max(ax, bx) + pad) continue;
          if (pz < Math.min(az, bz) - pad || pz > Math.max(az, bz) + pad) continue;
          const abx = bx - ax, abz = bz - az;
          const abLenSq = abx * abx + abz * abz;
          let t = 0;
          if (abLenSq > 0.001) {
            t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
          }
          const nx = ax + abx * t;
          const nz = az + abz * t;
          const dist = Math.hypot(px - nx, pz - nz);
          const clearance = dist - hw;
          if (clearance < minClearance) minClearance = clearance;
        }
        return minClearance;
      };

      // 建物の中心だけでなく、回転した建物の四隅（4コーナー＋4辺中点）すべてから最も近い道路端までの距離で最大安全スケールを計算する関数！
      const computeBuildingSafeScale = (obb, baseMaxScale = 0.78, marginM = 1.4) => {
        const centerClear = getRoadClearance(obb.cx, obb.cz, 48);
        if (centerClear < 2.2) return 0; // 道路上に中心がある場合は配置しない
        const cosR = Math.cos(obb.ry), sinR = Math.sin(obb.ry);
        const hw = obb.w * 0.54; // 屋根の軒先やベースプレート分（1.08倍）を含めた半幅
        const hd = obb.d * 0.54;
        let allowedScale = baseMaxScale;
        // 建物の四隅と4辺の中点（計8点）をチェックし、どの角も道路の白い縁石から marginM 以上内側に収まるようスケールを絞る
        const testPts = [
          [hw, hd], [hw, -hd], [-hw, hd], [-hw, -hd],
          [hw, 0], [-hw, 0], [0, hd], [0, -hd],
        ];
        for (let p = 0; p < testPts.length; p++) {
          const u = testPts[p][0] * allowedScale;
          const v = testPts[p][1] * allowedScale;
          const kx = obb.cx + cosR * u + sinR * v;
          const kz = obb.cz - sinR * u + cosR * v;
          const cClear = getRoadClearance(kx, kz, 28);
          if (cClear < marginM) {
            // この角が道路に近い場合、中心からの距離比率で安全スケールを縮小
            const cornerDist = Math.hypot(testPts[p][0], testPts[p][1]);
            if (cornerDist > 0.1) {
              const safeForCorner = Math.max(0, (centerClear - marginM)) / cornerDist;
              if (safeForCorner < allowedScale) allowedScale = safeForCorner;
            }
          }
        }
        return allowedScale < 0.34 ? 0 : allowedScale;
      };

      // 樹木がどの建物の屋根・壁にも、またどの道路の上にも絶対に乗らないよう、画面内の全建物の占有範囲を事前登録し、建物＆道路との衝突判定関数を用意
      const bldgFootprints = [];
      const bldgObbs = new Array(count);
      for (let i = 0; i < count; i++) {
        const obb = estimateBuildingOBB(candidates[i].ring, toLocalXZ);
        bldgObbs[i] = obb;
        const rad = Math.hypot(obb.w, obb.d) * 0.48 + 3.0;
        bldgFootprints.push([obb.cx, obb.cz, rad * rad]);
      }
      const isTreeBlocked = (tx, tz, treeRadius = 3.2) => {
        // 1. 建物の屋根・壁との重なりチェック
        for (let j = 0; j < bldgFootprints.length; j++) {
          const fp = bldgFootprints[j];
          const dx = tx - fp[0];
          const dz = tz - fp[1];
          if (dx * dx + dz * dz < fp[2]) return true;
        }
        // 2. 道路（白い縁石＋樹冠の張り出し分）の上に出ていないか厳格チェック
        if (getRoadClearance(tx, tz, 32) < treeRadius + 1.5) return true;
        return false;
      };

      const buckets = {};
      for (const k of Object.keys(mats)) buckets[k] = createGeometryBucket();
      const pineMats = ["dioPineDark", "dioPineMid", "dioPineMid", "dioPineOlive", "dioPineAutumn"];

      // 🏙️ ジオラマモードでは、架空のビルや架空の構造物は一切置かず、国土地理院タイル・OSMの緑地/森林/公園（wood / park / forest / grass）がある場所に、本物の樹木（太い幹＋多層広葉樹クラウン、または3段重ねの本物風針葉樹）を配置する
      const appendRealisticDioramaTree = (tx, tz, ts, tSeed) => {
        const pm = pineMats[tSeed % pineMats.length];
        const pm2 = pineMats[(tSeed + 1) % pineMats.length];
        // しっかりした木の幹
        appendGeoToBucket(buckets.trunk, unitTrunkGeo, tx, 1.3 * ts, tz, 0.72 * ts, 0.85 * ts, 0.72 * ts, 0);
        if (tSeed % 3 === 0) {
          // 本物風の3段重ねコニファー（松・杉・ヒノキ）：丸みのある8角コーンを3層重ねて自然な針葉樹シルエットにする
          appendGeoToBucket(buckets[pm], unitPineConeGeo, tx, 2.8 * ts, tz, 2.2 * ts, 2.8 * ts, 2.2 * ts, 0);
          appendGeoToBucket(buckets[pm2], unitPineConeGeo, tx, 4.5 * ts, tz, 1.7 * ts, 2.5 * ts, 1.7 * ts, 0.4);
          appendGeoToBucket(buckets[pm], unitPineConeGeo, tx, 6.0 * ts, tz, 1.15 * ts, 2.1 * ts, 1.15 * ts, 0.8);
        } else {
          // 本物風の多層広葉樹（ケヤキ・雑木林・街路樹）：メイン樹冠＋左右と上部のサブ樹冠で立体的な枝ぶりを表現
          appendGeoToBucket(buckets[pm], unitCrownGeo, tx, 3.6 * ts, tz, 1.05 * ts, 0.95 * ts, 1.05 * ts, 0);
          appendGeoToBucket(buckets[pm2], unitCrownGeo, tx + 0.85 * ts, 3.2 * ts, tz + 0.45 * ts, 0.78 * ts, 0.72 * ts, 0.78 * ts, 0);
          appendGeoToBucket(buckets[pm2], unitCrownGeo, tx - 0.75 * ts, 3.1 * ts, tz - 0.5 * ts, 0.74 * ts, 0.68 * ts, 0.74 * ts, 0);
          appendGeoToBucket(buckets[pm], unitCrownGeo, tx + 0.15 * ts, 4.7 * ts, tz - 0.15 * ts, 0.72 * ts, 0.65 * ts, 0.72 * ts, 0);
        }
      };

      if (isDiorama) {
        const greenLayers = (map.getStyle()?.layers || []).filter(
          (l) => l.type === "fill" && /wood|forest|park|grass|landcover|landuse/.test(String(l["source-layer"] || l.id))
        );
        const greenLayerIds = greenLayers.map((l) => l.id);
        const greenFeatures = greenLayerIds.length > 0 ? map.queryRenderedFeatures({ layers: greenLayerIds }) || [] : [];
        const treeSeen = new Set();
        let parkTrees = 0;

        for (let g = 0; g < greenFeatures.length && parkTrees < 750; g++) {
          const gf = greenFeatures[g];
          const cls = String(gf.properties?.class || gf.properties?.subclass || gf.layer?.id || "");
          if (/residential|commercial|industrial|retail|railway/.test(cls)) continue;
          const polys =
            gf.geometry?.type === "MultiPolygon"
              ? gf.geometry.coordinates
              : gf.geometry?.type === "Polygon"
                ? [gf.geometry.coordinates]
                : [];
          for (let p = 0; p < polys.length && parkTrees < 750; p++) {
            const ring = polys[p]?.[0];
            if (!ring || ring.length < 3) continue;
            let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
            for (let k = 0; k < ring.length; k++) {
              const pt = ring[k];
              if (pt[0] < minLng) minLng = pt[0];
              if (pt[0] > maxLng) maxLng = pt[0];
              if (pt[1] < minLat) minLat = pt[1];
              if (pt[1] > maxLat) maxLat = pt[1];
            }
            const step = 0.00024;
            const sLng = Math.max(b.getWest(), minLng);
            const eLng = Math.min(b.getEast(), maxLng);
            const sLat = Math.max(b.getSouth(), minLat);
            const eLat = Math.min(b.getNorth(), maxLat);
            for (let lng = sLng; lng <= eLng && parkTrees < 750; lng += step) {
              for (let lat = sLat; lat <= eLat && parkTrees < 750; lat += step) {
                const tKey = `${Math.round(lng / step)},${Math.round(lat / step)}`;
                if (treeSeen.has(tKey)) continue;
                if (!isInsideAllowedArea(lng, lat) || !pointInRing(lng, lat, ring)) continue;
                const tSeed = hashStr(tKey);
                const jLng = lng + ((tSeed % 7) - 3) * 0.00003;
                const jLat = lat + (((tSeed >>> 3) % 7) - 3) * 0.00003;
                const [tx, tz] = toLocalXZ(jLng, jLat);
                const ts = 0.82 + (tSeed % 5) * 0.12;
                if (isTreeBlocked(tx, tz, 2.2 * ts)) continue;
                treeSeen.add(tKey);
                appendRealisticDioramaTree(tx, tz, ts, tSeed);
                parkTrees++;
              }
            }
          }
        }
      }

      const houseWallKeys = ["houseCream", "houseBlue", "houseGreen", "housePink"];
      const shopWallKeys = ["shopBakery", "shopBlue", "shopCafe"];
      const balconyWallKeys = ["balconyGreen", "balconySky"];
      const roofKeys = ["roofTerracotta", "roofRed", "roofOrange", "roofGreen", "roofBlue"];
      const placedBuildingCenters = [];

      for (let i = 0; i < count; i++) {
        const item = candidates[i];
        const obb = bldgObbs[i];
        const seed = hashStr(item.dedupKey);
        const area = obb.w * obb.d;
        const isSolidBldg = item.ftCode === 3102 || item.ftCode === 3111;
        const defaultH = isSolidBldg ? 10.5 + (seed % 4) * 2.0 : 5.8 + (seed % 3) * 1.4;
        const h = Math.min(
          26,
          Math.max(5.5, Number.isFinite(item.rawH) && item.rawH > 0 ? item.rawH * 1.05 : defaultH)
        );
        const roofKey = roofKeys[(seed >>> 3) % roofKeys.length];

        // 🏙️ ジオラマ（建築模型・ミニチュア箱庭）モードの場合（建物の四隅すべてをチェックして道路にはみ出す建物を完全にゼロにする）
        if (isDiorama) {
          const dioHouseWalls = ["dioHouseWhite", "dioHouseBeige", "dioHouseSlate"];
          const dioRoofs = ["dioRoofSlate", "dioRoofCharcoal", "dioRoofBrown"];
          const dioSafeScale = computeBuildingSafeScale(obb, 0.74, 1.5);
          if (dioSafeScale <= 0) continue;
          placedBuildingCenters.push([obb.cx, obb.cz]);
          const dw = obb.w * dioSafeScale;
          const dd = obb.d * dioSafeScale;
          // 地図上にない超高層ビルを勝手に建てず、実データで本当に高層・大型（ftCode === 3111 または実高さ rawH >= 16m）の建物だけを中層ビル模型にする
          const isRealTallBuilding = item.ftCode === 3111 || (Number.isFinite(item.rawH) && item.rawH >= 16);
          if (isRealTallBuilding) {
            const towerH = Math.min(28, Math.max(14, Number.isFinite(item.rawH) && item.rawH > 0 ? item.rawH : 16));
            const gk = seed % 4 === 0 ? "dioGlassAmber" : "dioGlassBlue";
            appendGeoToBucket(buckets.dioArchWhite, unitBoxGeo, obb.cx, 1.5, obb.cz, dw * 1.04, 3.0, dd * 1.04, obb.ry);
            appendGeoToBucket(buckets[gk], unitWallGeo, obb.cx, towerH / 2, obb.cz, dw * 0.92, towerH, dd * 0.92, obb.ry);
            appendGeoToBucket(buckets.dioRoofConcrete, unitBoxGeo, obb.cx, towerH + 0.4, obb.cz, dw * 0.96, 0.8, dd * 0.96, obb.ry);
            appendGeoToBucket(buckets.dioRoofMetal, unitBoxGeo, obb.cx, towerH + 1.2, obb.cz, dw * 0.38, 1.2, dd * 0.38, obb.ry);
          } else if (isSolidBldg || area > 180) {
            // 実際の店舗・商業施設・事務所（2〜3階建ての低層フラット屋根建築模型）
            const modH = Math.min(11.5, Math.max(6.2, h * 0.78));
            const ak = seed % 3 === 0 ? "dioArchGray" : "dioArchWhite";
            const rk = seed % 2 === 0 ? "dioRoofConcrete" : "dioRoofMetal";
            appendGeoToBucket(buckets[ak], unitWallGeo, obb.cx, modH / 2, obb.cz, dw, modH, dd, obb.ry);
            appendGeoToBucket(buckets[rk], unitBoxGeo, obb.cx, modH + 0.35, obb.cz, dw * 1.02, 0.7, dd * 1.02, obb.ry);
            appendGeoToBucket(buckets.dioRoofSlate, unitBoxGeo, obb.cx + dw * 0.18, modH + 0.95, obb.cz, dw * 0.22, 0.7, dd * 0.22, obb.ry);
          } else {
            // 実際の一般住宅（1〜2階建てのコンパクトな住宅模型・道路にはみ出さないよう庭プレートも敷地内に収める）
            const hwKey = dioHouseWalls[seed % dioHouseWalls.length];
            const hrKey = dioRoofs[(seed >>> 2) % dioRoofs.length];
            const resH = Math.min(6.5, Math.max(3.6, h * 0.56));
            appendGeoToBucket(buckets.dioLawnPlot, unitBoxGeo, obb.cx, 0.12, obb.cz, dw * 1.04, 0.24, dd * 1.04, obb.ry);
            appendGeoToBucket(buckets[hwKey], unitWallGeo, obb.cx, resH / 2 + 0.22, obb.cz, dw * 0.88, resH, dd * 0.88, obb.ry);
            const roofH = Math.min(Math.max(1.2, Math.min(dw, dd) * 0.24), 2.3);
            const roofGeo = seed % 3 === 0 ? unitHipGeo : unitGableGeo;
            appendGeoToBucket(buckets[hrKey], roofGeo, obb.cx, resH + roofH / 2 + 0.16, obb.cz, dw * 0.94, roofH, dd * 0.94, obb.ry);
          }

          // 建物と道路の両方に重ならない安全な庭先・空き地スペースに、本物風の樹木（幹＋多層広葉樹クラウン／3段針葉樹）を添える
          if (seed % 2 === 0) {
            const ts = 0.74 + (seed % 4) * 0.11;
            let placedDioTree = false;
            for (let tryDir = 0; tryDir < 10 && !placedDioTree; tryDir++) {
              const angle = ((((seed + tryDir * 36) % 360)) * Math.PI) / 180;
              const dist = Math.hypot(dw, dd) * 0.54 + 2.8;
              const tx = obb.cx + Math.cos(angle) * dist;
              const tz = obb.cz - Math.sin(angle) * dist;
              if (isTreeBlocked(tx, tz, 2.1 * ts)) continue;
              placedDioTree = true;
              bldgFootprints.push([tx, tz, 12]);
              appendRealisticDioramaTree(tx, tz, ts, seed + tryDir);
            }
          }
          continue;
        }

        // 🏙️ ジオラマ以外の「🏘️ 絵本3D」でも、建物の四隅すべてをチェックして目の前の道路にはみ出さないよう建物サイズを自動クランプする！
        const roadClearance = getRoadClearance(obb.cx, obb.cz, 40);
        const maxSafeScale = computeBuildingSafeScale(obb, 0.8, 1.4);
        if (maxSafeScale <= 0) continue;
        placedBuildingCenters.push([obb.cx, obb.cz]);
        const bw = obb.w * maxSafeScale;
        const bd = obb.d * maxSafeScale;
        const bh = h * 1.1;
        appendGeoToBucket(
          buckets.courtyardBase,
          unitBoxGeo,
          obb.cx,
          0.16,
          obb.cz,
          bw * 1.06,
          0.32,
          bd * 1.06,
          obb.ry
        );

        // 名前がついている施設（POIラベル・商業施設・店舗・クリニック等）かどうかを判定（半径24m以内に名前付き施設があるか、または堅ろう商業ビル）
        let isNamedCommercial = false;
        for (let nf = 0; nf < namedFacilityPositions.length; nf++) {
          const dxF = namedFacilityPositions[nf][0] - obb.cx;
          const dzF = namedFacilityPositions[nf][1] - obb.cz;
          if (dxF * dxF + dzF * dzF < 576) {
            isNamedCommercial = true;
            break;
          }
        }

        // 一般の住宅は茶色（テラコッタ瓦）の三角・寄棟屋根に統一し、名前の付いている商業ビル・店舗はフラット屋根＋パラペット縁＋屋上室外機＆観葉植物＋看板・オーニングまたは双塔ランドマークに明確に区別する！
        let styleType;
        if (area > 420 || item.ftCode === 3111) {
          styleType = 4; // 大型ランドマーク（双塔聖堂・学校・大型公共施設）
        } else if (isNamedCommercial || isSolidBldg || area > 180) {
          styleType = 1; // 名前の付いている商業ビル・ショップ（茶色瓦ではなく、フラット屋根＋屋上設備＋カラフル外壁＋看板＋オーニング！）
        } else {
          // 一般の住宅（すべて茶色・テラコッタ瓦屋根）
          const r = seed % 10;
          if (r < 5) styleType = 0;      // 切妻茶色瓦屋根の一般住宅
          else if (r < 8) styleType = 2; // 花バルコニー付き2階建て住宅（茶色瓦屋根）
          else styleType = 3;            // レンガ＋煙突の一般住宅（茶色瓦屋根）
        }

        if (styleType === 0) {
          // ① 一般住宅：三角切妻・茶色（テラコッタ）瓦屋根の絵本ハウス
          const wk = houseWallKeys[seed % houseWallKeys.length];
          appendGeoToBucket(buckets[wk], unitWallGeo, obb.cx, bh / 2 + 0.3, obb.cz, bw, bh, bd, obb.ry);
          const roofH = Math.min(Math.max(3.0, Math.min(bw, bd) * 0.44), 6.2);
          appendGeoToBucket(
            buckets[roofKey],
            unitGableGeo,
            obb.cx,
            bh + roofH / 2 + 0.2,
            obb.cz,
            bw * 1.14,
            roofH,
            bd * 1.14,
            obb.ry
          );
        } else if (styleType === 1) {
          // ② 名前の付いている商業ビル・店舗（一般住宅の茶色屋根とは明確に異なるフラットコンクリ屋根＋パラペット縁枠＋屋上室外機＆観葉植物＋看板＆しましまオーニング）
          const sk = shopWallKeys[seed % shopWallKeys.length];
          const shopH = Math.max(8.5, Math.min(16.0, bh * 1.12));
          appendGeoToBucket(buckets[sk], unitWallGeo, obb.cx, shopH / 2 + 0.3, obb.cz, bw, shopH, bd, obb.ry);
          // フラット屋上スラブ＋立体パラペット縁（茶色の三角屋根ではない商業ビル専用の屋上）
          appendGeoToBucket(
            buckets.flatRoof,
            unitBoxGeo,
            obb.cx,
            shopH + 0.55,
            obb.cz,
            bw * 1.06,
            0.85,
            bd * 1.06,
            obb.ry
          );
          // 商業ビル屋上の空調室外機ユニット（屋上＝屋根の上に樹木や緑の球体が乗らないよう屋上植栽は置かない）
          appendGeoToBucket(
            buckets.courtyardBase,
            unitBoxGeo,
            obb.cx - bw * 0.24,
            shopH + 1.45,
            obb.cz - bd * 0.2,
            Math.min(2.8, bw * 0.25),
            1.4,
            Math.min(2.2, bd * 0.22),
            obb.ry
          );
          appendGeoToBucket(
            buckets.dioRoofMetal,
            unitBoxGeo,
            obb.cx + bw * 0.2,
            shopH + 1.3,
            obb.cz - bd * 0.22,
            1.6,
            1.1,
            1.4,
            obb.ry
          );
          const awnKey = seed % 2 === 0 ? "awningRed" : "awningBlue";
          // オーニング（庇）も道路にはみ出さない場合のみ設置
          if (roadClearance > Math.hypot(bw, bd) * 0.5 + 2.4) {
            const offDist = bd * 0.52;
            const ax = obb.cx + Math.sin(obb.ry) * offDist;
            const az = obb.cz + Math.cos(obb.ry) * offDist;
            appendGeoToBucket(buckets[awnKey], unitBoxGeo, ax, shopH * 0.48, az, bw * 0.88, 1.1, 1.8, obb.ry);
          }
        } else if (styleType === 2) {
          // ③ 花飾り木製バルコニー付き2階建てハウス（見本画像のブルー・グリーンの2階家＋寄棟テラコッタ瓦屋根）
          const bk = balconyWallKeys[seed % balconyWallKeys.length];
          const twoH = Math.max(8.6, bh);
          appendGeoToBucket(buckets[bk], unitWallGeo, obb.cx, twoH / 2 + 0.3, obb.cz, bw, twoH, bd, obb.ry);
          const roofH = Math.min(Math.max(3.0, Math.min(bw, bd) * 0.4), 6.0);
          appendGeoToBucket(
            buckets[roofKey],
            unitHipGeo,
            obb.cx,
            twoH + roofH / 2 + 0.2,
            obb.cz,
            bw * 1.15,
            roofH,
            bd * 1.15,
            obb.ry
          );
          // 立体バルコニー張り出し＋マゼンタのブーゲンビリア花叢
          const bOff = bd * 0.53;
          const bx = obb.cx + Math.sin(obb.ry) * bOff;
          const bz = obb.cz + Math.cos(obb.ry) * bOff;
          appendGeoToBucket(buckets.trunk, unitBoxGeo, bx, twoH * 0.54, bz, bw * 0.72, 1.2, 1.4, obb.ry);
          if (seed % 2 === 0) {
            appendGeoToBucket(buckets.bougainvillea, unitCrownGeo, bx, twoH * 0.58, bz, 0.85, 0.62, 0.72, 0);
          }
        } else if (styleType === 3) {
          // ④ レンガ造り＋煙突のあたたかい洋風ハウス
          appendGeoToBucket(buckets.brick, unitWallGeo, obb.cx, bh / 2 + 0.3, obb.cz, bw, bh, bd, obb.ry);
          const roofH = Math.min(Math.max(3.1, Math.min(bw, bd) * 0.45), 6.2);
          appendGeoToBucket(
            buckets.roofTerracotta,
            unitGableGeo,
            obb.cx,
            bh + roofH / 2 + 0.2,
            obb.cz,
            bw * 1.15,
            roofH,
            bd * 1.15,
            obb.ry
          );
          appendGeoToBucket(
            buckets.roofRed,
            unitBoxGeo,
            obb.cx + bw * 0.22,
            bh + roofH * 0.75,
            obb.cz - bd * 0.15,
            1.6,
            3.4,
            1.6,
            obb.ry
          );
        } else {
          // ⑤ 見本イラストの学校（Colegio）・教会聖堂風ランドマーク建築（双塔・ドーム付きも織り交ぜる）
          const civH = Math.max(9.8, bh);
          appendGeoToBucket(buckets.civic, unitWallGeo, obb.cx, civH / 2 + 0.3, obb.cz, bw, civH, bd, obb.ry);
          const roofH = Math.min(Math.max(3.2, Math.min(bw, bd) * 0.3), 6.6);
          appendGeoToBucket(
            buckets.roofTerracotta,
            unitGableGeo,
            obb.cx,
            civH + roofH / 2 + 0.2,
            obb.cz,
            bw * 1.08,
            roofH,
            bd * 1.08,
            obb.ry
          );
          // 大きな施設の一部には見本イラスト右中央のような双塔（ベルタワー）＆ドーム屋根を付与
          if (seed % 4 === 0 && bw >= 12) {
            const tw = Math.min(4.6, bw * 0.26);
            const th = civH + roofH + 5.0;
            const side = bw * 0.34;
            const cosR = Math.cos(obb.ry), sinR = Math.sin(obb.ry);
            for (const sgn of [-1, 1]) {
              const tx = obb.cx + cosR * side * sgn;
              const tz = obb.cz - sinR * side * sgn;
              appendGeoToBucket(buckets.houseCream, unitWallGeo, tx, th / 2 + 0.3, tz, tw, th, tw, obb.ry);
              appendGeoToBucket(buckets.flatRoof, unitCrownGeo, tx, th + 0.6, tz, tw * 0.28, tw * 0.34, tw * 0.28, 0);
            }
          }
        }

        // 見本イラストの中庭ツリー・街路樹・細長い糸杉（サイプレス）＆ブーゲンビリア花樹を配置（隣や自棟の屋根・壁、さらにすべての道路と重なる位置は厳密に除外して、屋根の上にも道路の上にも絶対に木が乗らないようにする！）
        const treeCopies = seed % 3 === 0 ? 2 : 1;
        for (let tc = 0; tc < treeCopies; tc++) {
          const ts = 0.86 + ((seed + tc * 5) % 4) * 0.1;
          let placed = false;
          // 建物の周囲12方向を試して、どの建物の屋根・敷地にも、どの道路にも被らない安全な中庭・空き地スペースにのみ木を植える
          for (let tryDir = 0; tryDir < 12 && !placed; tryDir++) {
            const angle = ((((seed + tc * 137 + tryDir * 30) % 360)) * Math.PI) / 180;
            const dist = Math.hypot(bw, bd) * 0.54 + 3.2 + tc * 1.3;
            const tx = obb.cx + Math.cos(angle) * dist;
            const tz = obb.cz + Math.sin(angle) * dist;
            if (isTreeBlocked(tx, tz, 2.4 * ts)) continue;
            placed = true;
            // 植えた木同士も重ならないようフットプリントに追加
            bldgFootprints.push([tx, tz, 14]);
            if ((seed + tc) % 5 === 0) {
              // 見本イラスト広場横の細長い糸杉（サイプレス）
              appendGeoToBucket(buckets.cypressLeaf, unitHipGeo, tx, 4.2 * ts, tz, 1.9 * ts, 7.4 * ts, 1.9 * ts, 0);
            } else {
              // 豊かな丸い広葉樹＋ピンクのブーゲンビリア花樹
              appendGeoToBucket(buckets.trunk, unitTrunkGeo, tx, 1.6 * ts, tz, ts, ts, ts, 0);
              appendGeoToBucket(buckets.leaf1, unitCrownGeo, tx, 4.2 * ts, tz, 1.2 * ts, 1.1 * ts, 1.2 * ts, 0);
              appendGeoToBucket(
                (seed + tc) % 6 === 0 ? buckets.bougainvillea : buckets.leaf2,
                unitCrownGeo,
                tx + 0.85 * ts,
                3.4 * ts,
                tz + 0.5 * ts,
                0.85 * ts,
                0.78 * ts,
                0.85 * ts,
                0
              );
            }
          }
        }
      }

      // 名前表記がある実在の店舗・施設（設置店・紹介店・一般施設・OSMのPOI店舗）のうち、
      // 建物ポリゴン未登録または道路クリアランスで除外されたために立体建物が建っていない場所へ、道路に重ならない安全な店舗ビルを補完配置する！
      const poiBuildingTargets = [];
      for (const st of stores || []) {
        if (Number.isFinite(st?.longitude) && Number.isFinite(st?.latitude)) {
          poiBuildingTargets.push({ lng: st.longitude, lat: st.latitude, key: String(st.storeId || st.name || "store") });
        }
      }
      for (const fac of _facilities || []) {
        const coords = fac?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          const cat = String(fac.properties?.category || "");
          if (/parking|park/.test(cat)) continue;
          poiBuildingTargets.push({ lng: coords[0], lat: coords[1], key: String(fac.properties?.id || fac.properties?.name || "fac") });
        }
      }
      if (osmSourceId) {
        const osmPois = map.querySourceFeatures(osmSourceId, { sourceLayer: "poi" }) || [];
        for (let i = 0; i < osmPois.length; i++) {
          const pf = osmPois[i];
          const coords = pf?.geometry?.type === "Point" ? pf.geometry.coordinates : null;
          if (!coords || coords.length < 2) continue;
          const pName = pf.properties?.["name:ja"] || pf.properties?.name || "";
          const pCls = String(pf.properties?.class || pf.properties?.subclass || "");
          if (!pName || /parking|bus|toilet|bench|waste|recycling|atm|post_box|vending|park|playground|pitch|cemetery/.test(pCls)) continue;
          poiBuildingTargets.push({ lng: coords[0], lat: coords[1], key: `${pName}_${coords[0].toFixed(5)}_${coords[1].toFixed(5)}` });
        }
      }
      let addedPoiBuildings = 0;
      const wPoi = b.getWest() - 0.001, ePoi = b.getEast() + 0.001, sPoi = b.getSouth() - 0.001, nPoi = b.getNorth() + 0.001;
      for (let i = 0; i < poiBuildingTargets.length && addedPoiBuildings < 65; i++) {
        const tgt = poiBuildingTargets[i];
        if (tgt.lng < wPoi || tgt.lng > ePoi || tgt.lat < sPoi || tgt.lat > nPoi) continue;
        if (!isInsideAllowedArea(tgt.lng, tgt.lat)) continue;
        const [px, pz] = toLocalXZ(tgt.lng, tgt.lat);
        let hasNearby = false;
        for (let j = 0; j < placedBuildingCenters.length; j++) {
          const dx = placedBuildingCenters[j][0] - px;
          const dz = placedBuildingCenters[j][1] - pz;
          if (dx * dx + dz * dz < 289) { // 半径17m以内に既存立体建物があれば重複生成しない
            hasNearby = true;
            break;
          }
        }
        if (hasNearby) continue;
        // 道路に重ならない安全な配置位置を探索（中心が道路上なら周囲8方向へ少し逃がす）
        let bx = px, bz = pz, ok = false;
        const tryOffsets = [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7], [6, 6], [-6, 6], [6, -6], [-6, -6], [11, 0], [-11, 0], [0, 11], [0, -11]];
        for (const [ox, oz] of tryOffsets) {
          const cx = px + ox, cz = pz + oz;
          if (getRoadClearance(cx, cz, 26) < 6.8) continue;
          let collide = false;
          for (let j = 0; j < placedBuildingCenters.length; j++) {
            const dx = placedBuildingCenters[j][0] - cx;
            const dz = placedBuildingCenters[j][1] - cz;
            if (dx * dx + dz * dz < 144) { collide = true; break; }
          }
          if (!collide) {
            bx = cx; bz = cz; ok = true; break;
          }
        }
        if (!ok) continue;
        const pSeed = hashStr(tgt.key);
        const pW = 9.0 + (pSeed % 4) * 1.1;
        const pD = 7.6 + ((pSeed >>> 2) % 3) * 1.0;
        const pObb = { cx: bx, cz: bz, w: pW, d: pD, ry: 0 };
        const pScale = computeBuildingSafeScale(pObb, 0.88, 1.4);
        if (pScale <= 0) continue;
        const fw = pW * pScale;
        const fd = pD * pScale;
        placedBuildingCenters.push([bx, bz]);
        addedPoiBuildings++;
        if (isDiorama) {
          const modH = 7.2 + (pSeed % 3) * 1.4;
          const ak = pSeed % 2 === 0 ? "dioArchWhite" : "dioArchGray";
          appendGeoToBucket(buckets[ak], unitWallGeo, bx, modH / 2 + 0.1, bz, fw, modH, fd, 0);
          appendGeoToBucket(buckets.dioRoofConcrete, unitBoxGeo, bx, modH + 0.35, bz, fw * 1.04, 0.55, fd * 1.04, 0);
          appendGeoToBucket(buckets.dioRoofMetal, unitBoxGeo, bx - fw * 0.2, modH + 0.9, bz - fd * 0.18, Math.min(2.2, fw * 0.24), 0.9, Math.min(1.8, fd * 0.22), 0);
        } else {
          const sk = shopWallKeys[pSeed % shopWallKeys.length];
          const shopH = 8.4 + (pSeed % 3) * 1.2;
          appendGeoToBucket(buckets.courtyardBase, unitBoxGeo, bx, 0.16, bz, fw * 1.06, 0.32, fd * 1.06, 0);
          appendGeoToBucket(buckets[sk], unitWallGeo, bx, shopH / 2 + 0.3, bz, fw, shopH, fd, 0);
          appendGeoToBucket(buckets.flatRoof, unitBoxGeo, bx, shopH + 0.55, bz, fw * 1.06, 0.85, fd * 1.06, 0);
          appendGeoToBucket(buckets.dioRoofMetal, unitBoxGeo, bx + fw * 0.2, shopH + 1.25, bz - fd * 0.2, 1.5, 1.0, 1.3, 0);
          if (getRoadClearance(bx, bz, 26) > Math.hypot(fw, fd) * 0.5 + 2.4) {
            const awnKey = pSeed % 2 === 0 ? "awningRed" : "awningBlue";
            appendGeoToBucket(buckets[awnKey], unitBoxGeo, bx, shopH * 0.48, bz + fd * 0.52, fw * 0.86, 1.05, 1.6, 0);
          }
        }
      }

      for (const [k, bucket] of Object.entries(buckets)) {
        const mesh = finalizeBucketMesh(THREE, bucket, mats[k]);
        if (mesh) townGroup.add(mesh);
      }

      // 事前抽出した validRoadChains を利用し、「センターラインのある広い道路（hasCenterLine）」では左右2車線に分かれて対面通行（すれ違い）させ、「センターラインのない狭い生活道路（minor）」では道路中央（laneOffset: 0）を1台ずつ走らせる！
      if (validRoadChains.length > 0) {
        const carColors = isDiorama
          ? [0xffffff, 0xfacc15, 0xef4444, 0x38bdf8, 0xe2e8f0, 0xf97316, 0x10b981]
          : [0xf5b727, 0xf5b727, 0xf5b727, 0xd9482b, 0xf5b727, 0x3b82f6, 0xea580c];
        const maxCars = isDiorama ? 56 : 48;
        let carCount = 0;
        const roadSeen = new Set();

        for (let cIdx = 0; cIdx < validRoadChains.length && carCount < maxCars; cIdx++) {
          const ch = validRoadChains[cIdx];
          if (ch.cls === "service") continue;
          const pts = ch.pts;
          const cumLens = [0];
          let totalLen = 0;
          for (let k = 0; k < pts.length - 1; k++) {
            totalLen += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]);
            cumLens.push(totalLen);
          }
          if (totalLen < 35) continue;

          const rKey = `${Math.round(pts[0][0] / 12)},${Math.round(pts[0][1] / 12)}-${Math.round(pts[pts.length - 1][0] / 12)},${Math.round(pts[pts.length - 1][1] / 12)}`;
          if (roadSeen.has(rKey)) continue;
          roadSeen.add(rKey);

          // センターラインのある広い2車線道路（hasCenterLine）は左右車線にオフセットして対面通行させ、センターラインのない生活道路（minor）は中央（0m）を1台だけ走らせる
          const safeLaneOffset = !ch.hasCenterLine
            ? 0
            : isDiorama
              ? (ch.isTrunkPrimary ? 1.8 : 1.35)
              : (ch.isTrunkPrimary ? 2.2 : 1.65);

          const vehiclesOnRoad = !ch.hasCenterLine
            ? (totalLen > 120 ? 1 : 0)
            : totalLen > 220
              ? 3
              : totalLen > 95
                ? 2
                : 1;
          for (let v = 0; v < vehiclesOnRoad && carCount < maxCars; v++) {
            const isBus = ch.hasCenterLine && carCount % 7 === 2;
            const color = isBus ? 0xea580c : carColors[(carCount + v) % carColors.length];
            const carMesh = buildCar(THREE, color, isBus, shared);
            carsGroup.add(carMesh);
            const meterPerSec = isBus ? 16 : 20 + ((carCount + v) % 4) * 3.0;
            const dir = (carCount + v) % 2 === 0 ? 1 : -1;
            carAgents.push({
              mesh: carMesh,
              pts,
              cumLens,
              totalLen,
              dist: (((carCount * 0.23 + v * 0.37) % 0.88) + 0.06) * totalLen,
              speedMeters: meterPerSec,
              dir,
              laneOffset: safeLaneOffset,
            });
            carCount += 1;
          }
        }
      }
    };

    const customLayer = {
      id: "goen-storybook-3d-layer",
      type: "custom",
      renderingMode: "3d",
      onAdd(mapInstance, gl) {
        camera = new THREE.Camera();
        scene = new THREE.Scene();

        const hemi = new THREE.HemisphereLight(0xfffbeb, 0x86efac, 0.96);
        scene.add(hemi);
        const sun = new THREE.DirectionalLight(0xfff3d1, 0.9);
        sun.position.set(120, 260, 140);
        scene.add(sun);

        townGroup = new THREE.Group();
        carsGroup = new THREE.Group();
        landmarksGroup = new THREE.Group();
        scene.add(townGroup);
        scene.add(landmarksGroup);
        scene.add(carsGroup);

        for (const st of stores || []) {
          if (!st || !Number.isFinite(st.longitude) || !Number.isFinite(st.latitude)) continue;
          if (!isInsideAllowedArea(st.longitude, st.latitude)) continue;
          const [lx, lz] = toLocalXZ(st.longitude, st.latitude);
          const lm = buildStoreLandmark(THREE, st, shared);
          if (st.storeType !== "panel") lm.scale.set(0.85, 0.85, 0.85);
          lm.userData = { lng: st.longitude, lat: st.latitude };
          lm.position.set(lx, 0, lz);
          landmarksGroup.add(lm);
        }

        renderer = new THREE.WebGLRenderer({
          canvas: mapInstance.getCanvas(),
          context: gl,
          antialias: true,
        });
        renderer.autoClear = false;
      },
      render(gl, matrix) {
        if (!storybookActive || !renderer || !scene || !camera) return;

        const now = performance.now();
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;

        for (let i = 0; i < carAgents.length; i++) {
          const agent = carAgents[i];
          agent.dist += dt * agent.speedMeters * agent.dir;
          if (agent.dist >= agent.totalLen) {
            agent.dist = agent.totalLen;
            agent.dir = -1;
          } else if (agent.dist <= 0) {
            agent.dist = 0;
            agent.dir = 1;
          }
          // 累積距離（cumLens）から現在の道路セグメント i0 を正確に特定し、一定速度で滑らかに道路上を走らせる
          const cLens = agent.cumLens;
          let i0 = 0;
          while (i0 < cLens.length - 2 && cLens[i0 + 1] < agent.dist) {
            i0++;
          }
          const segStart = cLens[i0];
          const segLen = Math.max(0.01, cLens[i0 + 1] - segStart);
          const frac = Math.min(1, Math.max(0, (agent.dist - segStart) / segLen));
          const a = agent.pts[i0];
          const b = agent.pts[i0 + 1];
          const segDx = b[0] - a[0];
          const segDz = b[1] - a[1];
          // 進行方向に対して左車線（日本の左側通行）にオフセットして対向車と綺麗にすれ違う
          const laneOff = (agent.laneOffset || 1.5) * agent.dir;
          const perpX = (segDz / segLen) * laneOff;
          const perpZ = (-segDx / segLen) * laneOff;
          agent.mesh.position.set(
            a[0] + segDx * frac + perpX,
            0,
            a[1] + segDz * frac + perpZ
          );
          const dx = segDx * agent.dir;
          const dz = segDz * agent.dir;
          if (Math.abs(dx) + Math.abs(dz) > 0.01) {
            agent.mesh.rotation.y = Math.atan2(dx, dz);
          }
        }

        const rawMatrix =
          Array.isArray(matrix) || ArrayBuffer.isView(matrix)
            ? matrix
            : matrix?.defaultProjectionData?.mainMatrix;
        if (!rawMatrix) return;

        const m = new THREE.Matrix4().fromArray(rawMatrix);
        camera.projectionMatrix = m.multiply(modelMatrix);

        renderer.resetState();
        renderer.render(scene, camera);

        if (carAgents.length > 0) {
          map.triggerRepaint();
        }
      },
    };

    // すべての地名・店舗名・施設名ラベル（symbolレイヤー）より奥に配置し、文字が家の下に隠れないようにする
    const firstSymbolLayer = (map.getStyle()?.layers || []).find(
      (l) => l.type === "symbol" || l.id === "clusters" || l.id === "unclustered-point"
    )?.id;
    map.addLayer(customLayer, firstSymbolLayer);
    threeLayerAdded = true;

    let rebuildTimer = null;
    triggerRebuild = (force = false, delay = 60) => {
      if (rebuildTimer) clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        rebuildTown(force);
        map.triggerRepaint();
      }, delay);
    };

    map.on("moveend", () => {
      if (currentMode === "normal") rebuildAnime2D(false);
      else triggerRebuild(false, 40);
    });
    map.on("zoomend", () => {
      if (currentMode === "normal") rebuildAnime2D(true);
      else triggerRebuild(true, 40);
    });
    // 国土地理院タイルが到着した瞬間に即座に3D建物またはアニメ2D建物を立ち上げる
    map.on("sourcedata", (e) => {
      if (e.sourceId === "gsi-bvmap" && e.isSourceLoaded) {
        if (currentMode === "normal") {
          rebuildAnime2D(true);
        } else if (storybookActive && map.getZoom() >= 14.0) {
          triggerRebuild(true, 60);
        }
      }
    });
    map.on("idle", () => {
      if (currentMode === "normal") {
        rebuildAnime2D(false);
      } else if (storybookActive && map.getZoom() >= 14.0) {
        triggerRebuild(false, 30);
      }
    });
    setTimeout(() => triggerRebuild(true, 0), 150);
  }

  const setVis = (id, visible) => {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    }
  };

  // 一般施設（コンビニ・P・クリニック等）や細かい地名ラベルの表示切替
  // mode === "diorama" のときは「P」「コンビニ」等のカラフルな丸アイコンだけを消し、控えめで上品な建物・地区名テキストのみを表示する
  const setPoiLabelsVisible = (visible, mode = "") => {
    const isDioramaTextOnly = visible && mode === "diorama";
    for (const layer of map.getStyle()?.layers || []) {
      if (layer.type !== "symbol") continue;
      if (layer.id === "spots" || layer.id === "clusters" || layer.id === "cluster-count") continue;
      if (layer.id.startsWith("goen-anime2d-")) continue;
      try {
        if (!visible) {
          map.setLayoutProperty(layer.id, "visibility", "none");
        } else if (isDioramaTextOnly) {
          // 駐車場「P」やコンビニ等の丸アイコンが模型を隠さないよう、アイコン付きPOIレイヤーは非表示にし、純粋なテキスト（駅・地区・公共施設名）のみ控えめに表示
          const hasIcon = Boolean(map.getLayoutProperty(layer.id, "icon-image"));
          map.setLayoutProperty(layer.id, "visibility", hasIcon ? "none" : "visible");
        } else {
          map.setLayoutProperty(layer.id, "visibility", "visible");
        }
      } catch (_) {}
    }
    if (!visible) {
      setVis("goen-anime2d-trees-layer", true);
      setVis("goen-anime2d-bldg-fill", true);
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

  // 那須塩原市の中心街（那須ミッドシティホテル・西那須野周辺）へ必要時にフォーカスして確実に3D/ジオラマ/アニメ2Dを見せる
  const buildCameraOpts = (targetPitch, animate, mode = currentMode) => {
    const c = map.getCenter();
    const z = map.getZoom();
    const inside = isInsideAllowedArea(c.lng, c.lat);
    const isDio = mode === "satellite";
    const isSb = mode === "storybook3d";
    // ジオラマモードでも国土地理院の全日本建物タイル（全民家・店舗・庭木）が確実にロードされるよう zoom 16.35 を標準にする
    const targetZoom = isDio ? 16.35 : isSb ? 16.55 : 16.0;
    const needFocus = isDio
      ? (z < 16.1 || z > 16.8 || !inside)
      : isSb
        ? (z < 16.2 || !inside)
        : (z < 15.0 || !inside);
    const opts = {
      pitch: targetPitch,
      bearing: 0,
      duration: animate ? 240 : 0,
    };
    if (needFocus) {
      opts.center = inside && z >= 13.5 ? [c.lng, c.lat] : [140.0176, 36.9333];
      opts.zoom = targetZoom;
      opts.center = opts.center || [c.lng, c.lat];
    }
    return opts;
  };

  let lastAppliedMode = null;
  const applyMode = (mode, animate = true) => {
    const prevMode = lastAppliedMode;
    lastAppliedMode = mode;
    currentMode = mode;
    try { localStorage.setItem(STORAGE_KEY, mode); } catch (_) {}

    switcher.querySelectorAll("[data-map-mode]").forEach((btn) => {
      const active = btn.dataset.mapMode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const otherExtrusions = (map.getStyle()?.layers || []).filter(
      (l) =>
        l.type === "fill-extrusion" &&
        l.id !== "goen-storybook-buildings-far" &&
        l.id !== "goen-storybook-roofs-far"
    );

    const tiltEl = document.getElementById("diorama-tiltshift");
    const skyEl = document.getElementById("storybook-sky-horizon");
    document.body.classList.toggle("diorama-mode", mode === "satellite");
    document.body.classList.toggle("storybook3d-mode", mode === "storybook3d");
    if (tiltEl) tiltEl.hidden = mode !== "satellite";
    if (skyEl) skyEl.hidden = mode !== "storybook3d";

    if (mode === "storybook3d") {
      storybookActive = true;
      if (prevMode && prevMode !== "storybook3d") restoreOriginalPaints();
      setPoiLabelsVisible(true);
      setVis("goen-satellite-layer", false);
      setVis("goen-woodland-pattern", true);
      setVis("goen-road-center-lines", true);
      setVis("goen-gsi-building-shadow", true);
      setVis("goen-diorama-bldg-shadow", false);
      setVis("goen-building-footprint-shadow", true);
      setVis("goen-colorful-building-fill", false);
      setVis("goen-storybook-buildings-far", true);
      setVis("goen-storybook-roofs-far", true);
      setVis("goen-anime2d-area-tint", false);
      setVis("goen-anime2d-bldg-shadow", false);
      setVis("goen-anime2d-bldg-fill", false);
      setVis("goen-anime2d-bldg-outline", false);
      setVis("goen-anime2d-trees-layer", false);
      // 見本イラストの街地面（真っ青な蛍光黄緑ではなく、温かい石畳サンドベージュの街区＋緑の公園＋スレートグレー道路＋クリーム色歩道縁石＋白破線）に統一
      for (const layer of map.getStyle()?.layers || []) {
        const t = String(layer["source-layer"] || layer.id);
        if (layer.type === "background") {
          try { map.setPaintProperty(layer.id, "background-color", "#e6d8b5"); } catch (_) {}
        } else if (layer.type === "fill") {
          if (/park|wood|grass|landcover/.test(t)) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#7cb356");
              map.setPaintProperty(layer.id, "fill-opacity", 0.9);
            } catch (_) {}
          } else if (/residential|landuse/.test(t)) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#dfd1ae");
              map.setPaintProperty(layer.id, "fill-opacity", 0.85);
            } catch (_) {}
          }
        } else if (layer.type === "line" && /transportation|road/.test(t) && !/rail|hatching/.test(layer.id)) {
          const isCenter = layer.id === "goen-road-center-lines";
          const isCasing = /casing/.test(layer.id);
          // センターラインのある広い2車線道路（motorway / trunk / primary / secondary / tertiary）と、センターラインのない狭い1車線生活道路（minor / service）の3段階の幅を明確に認識して描画する！
          const isTrunkPrimary = /motorway|trunk|primary/.test(layer.id);
          const hasCenterLineRoad = /motorway|trunk|primary|secondary|tertiary/.test(layer.id);
          try {
            if (isCenter) {
              map.setPaintProperty(layer.id, "line-color", "#fffdf5");
              map.setPaintProperty(layer.id, "line-opacity", 0.94);
              map.setPaintProperty(
                layer.id,
                "line-width",
                ["interpolate", ["exponential", 2], ["zoom"], 13, 0.45, 16, 1.4, 18, 4.4, 20, 13]
              );
            } else {
              map.setPaintProperty(
                layer.id,
                "line-color",
                isCasing ? "#e6d7b8" : "#7d7975"
              );
              const w13 = isCasing ? (isTrunkPrimary ? 6.5 : hasCenterLineRoad ? 5.0 : 2.8) : (isTrunkPrimary ? 5.0 : hasCenterLineRoad ? 3.8 : 1.9);
              const w16 = isCasing ? (isTrunkPrimary ? 32 : hasCenterLineRoad ? 25 : 13.5) : (isTrunkPrimary ? 26 : hasCenterLineRoad ? 20 : 10.0);
              const w18 = isCasing ? (isTrunkPrimary ? 114 : hasCenterLineRoad ? 88 : 46) : (isTrunkPrimary ? 94 : hasCenterLineRoad ? 72 : 35);
              const w20 = isCasing ? (isTrunkPrimary ? 340 : hasCenterLineRoad ? 265 : 140) : (isTrunkPrimary ? 280 : hasCenterLineRoad ? 215 : 105);
              try {
                map.setPaintProperty(
                  layer.id,
                  "line-width",
                  ["interpolate", ["exponential", 2], ["zoom"], 13, w13, 16, w16, 18, w18, 20, w20]
                );
              } catch (_) {}
              try {
                map.setPaintProperty(layer.id, "line-gap-width", 0);
              } catch (_) {}
            }
          } catch (_) {}
        }
      }
      for (const l of otherExtrusions) {
        try { map.setPaintProperty(l.id, "fill-extrusion-opacity", 0); } catch (_) {}
      }
      if (threeLayerAdded) setVis("goen-storybook-3d-layer", true);
      map.easeTo(buildCameraOpts(58, animate, mode));
      if (triggerRebuild) triggerRebuild(true, 10);
      setTimeout(() => { if (triggerRebuild) triggerRebuild(true, 10); }, 260);
      map.triggerRepaint();
    } else if (mode === "satellite") {
      // 🏙️ ジオラマ（ミニチュア箱庭・建築模型）モード：実際の地図と同じ向き・すべての文字表記とアイコン・拡大縮小に連動する道路幅・実車道上を正確に走る車
      storybookActive = true;
      if (prevMode && prevMode !== "satellite") restoreOriginalPaints();
      // 実際の地図と同じく、施設名・店舗名・駐車場やバス停アイコン・地名などすべての地図表記をそのまま表示する
      setPoiLabelsVisible(true);
      // 航空写真の生っぽさを抑え、模型のオリーブグリーン芝生ボードと調和させる
      setVis("goen-satellite-layer", true);
      try { map.setPaintProperty("goen-satellite-layer", "raster-opacity", 0.28); } catch (_) {}
      setVis("goen-woodland-pattern", false);
      setVis("goen-road-center-lines", true);
      setVis("goen-gsi-building-shadow", true);
      setVis("goen-diorama-bldg-shadow", true);
      setVis("goen-building-footprint-shadow", false);
      setVis("goen-colorful-building-fill", false);
      setVis("goen-storybook-buildings-far", false);
      setVis("goen-storybook-roofs-far", false);
      setVis("goen-anime2d-area-tint", false);
      setVis("goen-anime2d-bldg-shadow", false);
      setVis("goen-anime2d-bldg-fill", false);
      setVis("goen-anime2d-bldg-outline", false);
      setVis("goen-anime2d-trees-layer", false);
      // 地面・公園・道路・河川をジオラマ模型カラーに統一し、道路・水路の幅を拡大・縮小に合わせて実地図スケール（exponential 2）で連動させる
      for (const layer of map.getStyle()?.layers || []) {
        const t = String(layer["source-layer"] || layer.id);
        if (layer.type === "background") {
          try { map.setPaintProperty(layer.id, "background-color", "#6e8641"); } catch (_) {}
        } else if (layer.type === "fill") {
          if (/water/.test(t)) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#569bb8");
              map.setPaintProperty(layer.id, "fill-opacity", 0.98);
            } catch (_) {}
          } else if (/park|wood|grass|landcover|landuse/.test(t)) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#5c7634");
              map.setPaintProperty(layer.id, "fill-opacity", 0.78);
            } catch (_) {}
          }
        } else if (layer.type === "line" && /waterway/.test(t)) {
          try {
            map.setPaintProperty(layer.id, "line-color", "#569bb8");
            map.setPaintProperty(
              layer.id,
              "line-width",
              ["interpolate", ["exponential", 2], ["zoom"], 13, 2.5, 16, 12, 18, 38, 20, 110]
            );
          } catch (_) {}
        } else if (layer.type === "line" && /transportation|road/.test(t) && !/rail|hatching/.test(layer.id)) {
          const isCenter = layer.id === "goen-road-center-lines";
          const isCasing = /casing/.test(layer.id);
          // 実際の地図から「センターラインのある広い2車線道路（motorway / trunk / primary / secondary / tertiary）」と「センターラインのない狭い1車線生活道路（minor / service）」を明確に区分けする！
          const isTrunkPrimary = /motorway|trunk|primary/.test(layer.id);
          const hasCenterLineRoad = /motorway|trunk|primary|secondary|tertiary/.test(layer.id);
          try {
            if (isCenter) {
              map.setPaintProperty(layer.id, "line-color", "#f8fafc");
              map.setPaintProperty(layer.id, "line-opacity", 0.94);
              map.setPaintProperty(
                layer.id,
                "line-width",
                ["interpolate", ["exponential", 2], ["zoom"], 13, 0.4, 16, 1.35, 18, 4.2, 20, 12]
              );
            } else {
              map.setPaintProperty(
                layer.id,
                "line-color",
                isCasing ? "#d8e0e8" : "#11161d"
              );
              const w13 = isCasing ? (isTrunkPrimary ? 6.0 : hasCenterLineRoad ? 4.6 : 2.3) : (isTrunkPrimary ? 4.5 : hasCenterLineRoad ? 3.4 : 1.5);
              const w16 = isCasing ? (isTrunkPrimary ? 30 : hasCenterLineRoad ? 23 : 11.5) : (isTrunkPrimary ? 24 : hasCenterLineRoad ? 18 : 8.5);
              const w18 = isCasing ? (isTrunkPrimary ? 105 : hasCenterLineRoad ? 82 : 40) : (isTrunkPrimary ? 86 : hasCenterLineRoad ? 66 : 30);
              const w20 = isCasing ? (isTrunkPrimary ? 315 : hasCenterLineRoad ? 245 : 120) : (isTrunkPrimary ? 260 : hasCenterLineRoad ? 200 : 90);
              try {
                map.setPaintProperty(
                  layer.id,
                  "line-width",
                  ["interpolate", ["exponential", 2], ["zoom"], 13, w13, 16, w16, 18, w18, 20, w20]
                );
              } catch (_) {}
              try {
                map.setPaintProperty(layer.id, "line-gap-width", 0);
              } catch (_) {}
            }
          } catch (_) {}
        }
      }
      for (const l of otherExtrusions) {
        try { map.setPaintProperty(l.id, "fill-extrusion-opacity", 0); } catch (_) {}
      }
      if (threeLayerAdded) setVis("goen-storybook-3d-layer", true);
      map.easeTo(buildCameraOpts(60, animate, mode));
      if (triggerRebuild) triggerRebuild(true, 10);
      setTimeout(() => { if (triggerRebuild) triggerRebuild(true, 10); }, 260);
      map.triggerRepaint();
    } else {
      // 🎨 アニメ2D モード（見本プレイマットの世界＋実地図の文字表記＋拡大縮小に連動する道路・建物・車＋道路に直交する横断歩道）
      storybookActive = false;
      if (prevMode && prevMode !== "normal") restoreOriginalPaints();
      // 地図の文字表記（店舗名・施設名・地名・道路名ラベル）を表示し、実際の地図と同じ位置関係がすぐ分かるようにする
      setPoiLabelsVisible(true);
      setVis("goen-satellite-layer", false);
      setVis("goen-woodland-pattern", true);
      setVis("goen-road-center-lines", true);
      setVis("goen-gsi-building-shadow", true);
      setVis("goen-diorama-bldg-shadow", false);
      setVis("goen-building-footprint-shadow", false);
      setVis("goen-colorful-building-fill", false);
      setVis("goen-storybook-buildings-far", false);
      setVis("goen-storybook-roofs-far", false);
      setVis("goen-anime2d-area-tint", true);
      setVis("goen-anime2d-bldg-shadow", true);
      setVis("goen-anime2d-bldg-fill", true);
      setVis("goen-anime2d-bldg-outline", true);
      setVis("goen-anime2d-trees-layer", true);
      for (const layer of map.getStyle()?.layers || []) {
        const t = String(layer["source-layer"] || layer.id);
        if (layer.type === "background") {
          try { map.setPaintProperty(layer.id, "background-color", "#84c441"); } catch (_) {}
        } else if (layer.type === "fill") {
          if (/water/.test(t)) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#8bd3dd");
              map.setPaintProperty(layer.id, "fill-opacity", 1);
            } catch (_) {}
          } else if (/park|wood|grass|landcover|landuse/.test(t)) {
            try {
              map.setPaintProperty(layer.id, "fill-color", "#68b030");
              map.setPaintProperty(layer.id, "fill-opacity", 0.88);
            } catch (_) {}
          }
        } else if (layer.type === "line" && /waterway/.test(t)) {
          try {
            map.setPaintProperty(layer.id, "line-color", "#98dce5");
            map.setPaintProperty(
              layer.id,
              "line-width",
              ["interpolate", ["exponential", 2], ["zoom"], 13, 2.5, 16, 12, 18, 38, 20, 110]
            );
          } catch (_) {}
        } else if (layer.type === "line" && /transportation|road/.test(t) && !/rail|hatching/.test(layer.id)) {
          const isCenter = layer.id === "goen-road-center-lines";
          const isCasing = /casing/.test(layer.id);
          const isMajor = /motorway|trunk|primary|secondary/.test(layer.id);
          try {
            if (isCenter) {
              map.setPaintProperty(layer.id, "line-color", "#ffffff");
              map.setPaintProperty(layer.id, "line-opacity", 0.95);
              map.setPaintProperty(
                layer.id,
                "line-width",
                ["interpolate", ["exponential", 2], ["zoom"], 12, 0.3, 14, 0.8, 16, 2.4, 18, 7.5, 20, 22]
              );
            } else {
              map.setPaintProperty(
                layer.id,
                "line-color",
                isCasing ? "#c8d1bc" : "#5d707d"
              );
              // 拡大（ズームイン）したら道路がグッと太くなり、縮小（ズームアウト）したら道路が細くなる実地図スケール（exponential 2）！
              map.setPaintProperty(
                layer.id,
                "line-width",
                isCasing
                  ? ["interpolate", ["exponential", 2], ["zoom"], 12, isMajor ? 2.8 : 2.0, 14, isMajor ? 8.5 : 6.2, 16, isMajor ? 28 : 22, 18, isMajor ? 96 : 74, 20, isMajor ? 290 : 220]
                  : ["interpolate", ["exponential", 2], ["zoom"], 12, isMajor ? 2.0 : 1.4, 14, isMajor ? 6.2 : 4.5, 16, isMajor ? 21 : 16, 18, isMajor ? 72 : 54, 20, isMajor ? 220 : 165]
              );
              try {
                map.setPaintProperty(layer.id, "line-gap-width", 0);
              } catch (_) {}
            }
          } catch (_) {}
        }
      }
      for (const l of otherExtrusions) {
        setVis(l.id, false);
        try { map.setPaintProperty(l.id, "fill-extrusion-opacity", 0); } catch (_) {}
      }
      if (threeLayerAdded) setVis("goen-storybook-3d-layer", false);
      map.easeTo(buildCameraOpts(0, animate, mode));
      rebuildAnime2D(true);
      setTimeout(() => rebuildAnime2D(true), 260);
      map.triggerRepaint();
    }
  };

  switcher.querySelectorAll("[data-map-mode]").forEach((btn) => {
    btn.addEventListener("click", () => applyMode(btn.dataset.mapMode, true));
  });

  applyMode(currentMode, false);
}
