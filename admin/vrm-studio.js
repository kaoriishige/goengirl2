import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils } from "@pixiv/three-vrm";

const W = 1080;
const H = 1920;

const SAMPLE_VRM_URLS = [
  "https://raw.githubusercontent.com/pixiv/three-vrm/dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm",
  "https://cdn.jsdelivr.net/gh/pixiv/three-vrm@dev/packages/three-vrm/examples/models/VRM1_Constraint_Twist_Sample.vrm"
];

const compCanvas = document.getElementById("comp-canvas");
const compCtx = compCanvas.getContext("2d");
const statusEl = document.getElementById("studio-status");

function setStatus(msg) {
  if (statusEl) statusEl.textContent = msg;
}

// Three.js オフスクリーンWebGLレンダラー（透過背景）
const webglRenderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true
});
webglRenderer.setSize(W, H, false);
webglRenderer.setPixelRatio(1);
webglRenderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, W / H, 0.1, 50);
camera.position.set(0, 1.28, 2.35);

const controls = new OrbitControls(camera, compCanvas);
controls.target.set(0, 1.05, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.update();

// アニメ調ライティング
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x64748b, 1.15);
scene.add(hemiLight);
const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.45);
dirLight.position.set(1.2, 2.4, 2.2);
scene.add(dirLight);
const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
rimLight.position.set(-1.5, 1.8, -1.5);
scene.add(rimLight);

// 状態管理
let currentVrm = null;
let builtinRig = null;
let rootGroup = new THREE.Group();
scene.add(rootGroup);

let bgImage = null;
let bgVideo = null;
let fgImage = null;
let bgColor = "#1e293b";

// 音声・リップシンク状態
let audioCtx = null;
let analyser = null;
let audioSourceNode = null;
let audioDestNode = null;
let currentAudioBuffer = null;
let isAudioPlaying = false;
let lipOpenness = 0;

// タイムライン／録画状態
let activeMotion = "talk";
let activeExpr = "happy";
let isRecordingSeq = false;
let seqStartPerf = 0;

// 3Dバッジスロット
const badgeSlots = [];
let pendingBadgeSlotId = null;

function createDefaultBadgeSlots() {
  badgeSlots.push(
    {
      id: "badge_1",
      label: "右襟バッジ (上/下)",
      boneName: "upperChest",
      x: 0.075,
      y: 0.04,
      z: 0.115,
      scale: 0.075,
      rotX: -0.08,
      rotY: 0.18,
      rotZ: 0.0,
      visible: true,
      texture: null,
      mesh: null,
      thumbUrl: ""
    },
    {
      id: "badge_2",
      label: "胸元ロゴ / Tシャツ柄",
      boneName: "upperChest",
      x: 0.0,
      y: -0.02,
      z: 0.125,
      scale: 0.16,
      rotX: 0.0,
      rotY: 0.0,
      rotZ: 0.0,
      visible: false,
      texture: null,
      mesh: null,
      thumbUrl: ""
    }
  );
}

function getAttachBone(boneName) {
  if (currentVrm && currentVrm.humanoid) {
    return (
      currentVrm.humanoid.getNormalizedBoneNode(boneName) ||
      currentVrm.humanoid.getNormalizedBoneNode("upperChest") ||
      currentVrm.humanoid.getNormalizedBoneNode("chest") ||
      currentVrm.humanoid.getNormalizedBoneNode("spine") ||
      currentVrm.scene
    );
  }
  if (builtinRig) {
    return builtinRig[boneName] || builtinRig.upperChest || builtinRig.root;
  }
  return null;
}

function rebuildBadgeMeshes() {
  for (const slot of badgeSlots) {
    if (slot.mesh && slot.mesh.parent) {
      slot.mesh.parent.remove(slot.mesh);
      slot.mesh.geometry.dispose();
      slot.mesh.material.dispose();
      slot.mesh = null;
    }
    const parentBone = getAttachBone(slot.boneName);
    if (!parentBone) continue;

    let mat;
    let aspect = 1;
    if (slot.texture) {
      const img = slot.texture.image;
      if (img && img.width && img.height) {
        aspect = img.width / img.height;
      }
      mat = new THREE.MeshBasicMaterial({
        map: slot.texture,
        transparent: true,
        alphaTest: 0.05,
        side: THREE.DoubleSide,
        depthWrite: true
      });
    } else {
      // 未設定時の位置確認用半透明プレート
      mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide
      });
    }

    const geo = new THREE.PlaneGeometry(slot.scale * aspect, slot.scale);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(slot.x, slot.y, slot.z);
    mesh.rotation.set(slot.rotX, slot.rotY, slot.rotZ);
    mesh.visible = slot.visible && (slot.texture !== null || !currentVrm ? true : false);
    if (slot.texture === null && slot.visible && (currentVrm || builtinRig)) {
      mesh.visible = true;
    }
    mesh.renderOrder = 5;
    parentBone.add(mesh);
    slot.mesh = mesh;
  }
}

function updateBadgeTransform(slot) {
  if (!slot.mesh) return;
  let aspect = 1;
  if (slot.texture && slot.texture.image && slot.texture.image.height) {
    aspect = slot.texture.image.width / slot.texture.image.height;
  }
  slot.mesh.geometry.dispose();
  slot.mesh.geometry = new THREE.PlaneGeometry(slot.scale * aspect, slot.scale);
  slot.mesh.position.set(slot.x, slot.y, slot.z);
  slot.mesh.rotation.set(slot.rotX, slot.rotY, slot.rotZ);
  slot.mesh.visible = slot.visible;
}

function renderBadgeListUI() {
  const listEl = document.getElementById("badge-list");
  if (!listEl) return;
  listEl.innerHTML = "";
  badgeSlots.forEach((slot) => {
    const div = document.createElement("div");
    div.className = "badge-item";
    div.innerHTML = `
      <div class="badge-item-head">
        <div style="display:flex; align-items:center; gap:8px;">
          ${slot.thumbUrl ? `<img class="badge-thumb" src="${slot.thumbUrl}" alt="">` : `<div class="badge-thumb" style="display:flex;align-items:center;justify-content:center;font-size:10px;color:#334155;">未設定</div>`}
          <strong style="font-size:12px;">${slot.label}</strong>
        </div>
        <div style="display:flex; gap:4px; align-items:center;">
          <label style="font-size:11px; display:flex; align-items:center; gap:3px; cursor:pointer;">
            <input type="checkbox" class="b-vis" ${slot.visible ? "checked" : ""}>表示
          </label>
          <button type="button" class="btn btn-primary btn-sm b-upload">画像選択</button>
        </div>
      </div>
      <div class="row-3">
        <div class="field" style="margin:0;">
          <label>左右 X (${slot.x.toFixed(3)})</label>
          <input type="range" class="b-x" min="-0.25" max="0.25" step="0.002" value="${slot.x}">
        </div>
        <div class="field" style="margin:0;">
          <label>上下 Y (${slot.y.toFixed(3)})</label>
          <input type="range" class="b-y" min="-0.25" max="0.25" step="0.002" value="${slot.y}">
        </div>
        <div class="field" style="margin:0;">
          <label>前後 Z (${slot.z.toFixed(3)})</label>
          <input type="range" class="b-z" min="0.02" max="0.25" step="0.002" value="${slot.z}">
        </div>
      </div>
      <div class="row-2" style="margin-top:6px;">
        <div class="field" style="margin:0;">
          <label>サイズ (${slot.scale.toFixed(3)})</label>
          <input type="range" class="b-scale" min="0.02" max="0.30" step="0.002" value="${slot.scale}">
        </div>
        <div class="field" style="margin:0;">
          <label>角度 Y (${slot.rotY.toFixed(2)})</label>
          <input type="range" class="b-ry" min="-1.0" max="1.0" step="0.02" value="${slot.rotY}">
        </div>
      </div>
    `;

    div.querySelector(".b-upload").addEventListener("click", () => {
      pendingBadgeSlotId = slot.id;
      document.getElementById("badge-file-input").click();
    });
    div.querySelector(".b-vis").addEventListener("change", (e) => {
      slot.visible = e.target.checked;
      updateBadgeTransform(slot);
    });
    const bindRange = (cls, key, labelPrefix) => {
      const inp = div.querySelector(cls);
      const lbl = inp.previousElementSibling;
      inp.addEventListener("input", (e) => {
        slot[key] = parseFloat(e.target.value);
        lbl.textContent = `${labelPrefix} (${slot[key].toFixed(key === "rotY" ? 2 : 3)})`;
        updateBadgeTransform(slot);
      });
    };
    bindRange(".b-x", "x", "左右 X");
    bindRange(".b-y", "y", "上下 Y");
    bindRange(".b-z", "z", "前後 Z");
    bindRange(".b-scale", "scale", "サイズ");
    bindRange(".b-ry", "rotY", "角度 Y");

    listEl.appendChild(div);
  });
}

function clearCurrentModel() {
  if (currentVrm) {
    rootGroup.remove(currentVrm.scene);
    VRMUtils.deepDispose(currentVrm.scene);
    currentVrm = null;
  }
  if (builtinRig) {
    rootGroup.remove(builtinRig.root);
    builtinRig = null;
  }
}

// フォールバック＆オフライン検証用のアニメ調3Dアバター生成
function loadBuiltinTestAvatar() {
  clearCurrentModel();
  const root = new THREE.Group();

  const toonRed = new THREE.MeshToonMaterial({ color: 0xdc2626 });
  const toonDark = new THREE.MeshToonMaterial({ color: 0x1e293b });
  const toonWhite = new THREE.MeshToonMaterial({ color: 0xf8fafc });
  const toonSkin = new THREE.MeshToonMaterial({ color: 0xfde2d2 });
  const toonHair = new THREE.MeshToonMaterial({ color: 0xec4899 });
  const toonJeans = new THREE.MeshToonMaterial({ color: 0x475569 });

  const hips = new THREE.Group();
  hips.position.set(0, 0.85, 0);
  root.add(hips);

  const spine = new THREE.Group();
  spine.position.set(0, 0.12, 0);
  hips.add(spine);

  const upperChest = new THREE.Group();
  upperChest.position.set(0, 0.22, 0);
  spine.add(upperChest);

  // 赤ジャケット胴体 + 白Tシャツ正面 + 黒襟
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.16), toonRed);
  torso.position.set(0, -0.04, 0);
  upperChest.add(torso);

  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.165), toonWhite);
  shirt.position.set(0, -0.04, 0.002);
  upperChest.add(shirt);

  const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.172), toonDark);
  lapelL.position.set(-0.075, -0.04, 0.003);
  upperChest.add(lapelL);

  const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.172), toonDark);
  lapelR.position.set(0.075, -0.04, 0.003);
  upperChest.add(lapelR);

  // 首・頭
  const head = new THREE.Group();
  head.position.set(0, 0.22, 0);
  upperChest.add(head);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 24), toonSkin);
  headMesh.position.set(0, 0.12, 0);
  head.add(headMesh);

  const hairMesh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), toonHair);
  hairMesh.position.set(0, 0.135, -0.01);
  head.add(hairMesh);

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.012, 28), toonDark);
  hatBrim.position.set(0, 0.23, 0);
  head.add(hatBrim);
  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.13, 24), toonDark);
  hatCrown.position.set(0, 0.295, 0);
  head.add(hatCrown);

  // 目・口（リップシンク対象）
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), eyeMat);
  eyeL.position.set(-0.045, 0.12, 0.125);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.045;
  head.add(eyeL, eyeR);

  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.014, 0.02), new THREE.MeshBasicMaterial({ color: 0xe11d48 }));
  mouth.position.set(0, 0.055, 0.126);
  head.add(mouth);

  // 腕・脚
  const armL = new THREE.Group();
  armL.position.set(-0.18, 0.10, 0);
  upperChest.add(armL);
  const armLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.34, 8, 12), toonRed);
  armLMesh.position.set(0, -0.18, 0);
  armL.add(armLMesh);

  const armR = new THREE.Group();
  armR.position.set(0.18, 0.10, 0);
  upperChest.add(armR);
  const armRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.34, 8, 12), toonRed);
  armRMesh.position.set(0, -0.18, 0);
  armR.add(armRMesh);

  const legL = new THREE.Group();
  legL.position.set(-0.08, -0.02, 0);
  hips.add(legL);
  const legLMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.56, 8, 12), toonJeans);
  legLMesh.position.set(0, -0.32, 0);
  legL.add(legLMesh);

  const legR = new THREE.Group();
  legR.position.set(0.08, -0.02, 0);
  hips.add(legR);
  const legRMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.56, 8, 12), toonJeans);
  legRMesh.position.set(0, -0.32, 0);
  legR.add(legRMesh);

  rootGroup.add(root);
  builtinRig = { root, hips, spine, upperChest, head, eyeL, eyeR, mouth, armL, armR, legL, legR };
  rebuildBadgeMeshes();
  document.getElementById("vrm-model-info").textContent = "内蔵テスト3Dアバター読込済み（.vrm読み込みで本番キャラに切替可能）";
  setStatus("内蔵テスト3Dモデル準備完了：バッジ追従・モーション・録画をすぐ試せます。");
}

async function loadVrmFromUrl(url, labelName) {
  setStatus(`VRMモデルを読み込み中... (${labelName})`);
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));

  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const vrm = gltf.userData.vrm;
        if (!vrm) {
          reject(new Error("VRMデータが見つかりませんでした"));
          return;
        }
        clearCurrentModel();
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(vrm);
        currentVrm = vrm;
        rootGroup.add(vrm.scene);
        rebuildBadgeMeshes();
        document.getElementById("vrm-model-info").textContent = `読込完了: ${labelName} (VRM ${vrm.meta?.metaVersion || "1.0"})`;
        setStatus(`VRM読込完了: ${labelName}`);
        resolve(vrm);
      },
      undefined,
      (err) => reject(err)
    );
  });
}

// モーション計算
function applyProceduralAnimation(elapsedSec, dt) {
  const mode = isRecordingSeq
    ? (elapsedSec < parseFloat(document.getElementById("seq-dur1").value || "5")
      ? document.getElementById("seq-part1").value
      : document.getElementById("seq-part2").value)
    : activeMotion;

  const blinkCycle = elapsedSec % 3.8;
  const blinkVal = blinkCycle > 3.62 ? Math.sin(((blinkCycle - 3.62) / 0.18) * Math.PI) : 0;

  if (currentVrm && currentVrm.humanoid) {
    const h = currentVrm.humanoid;
    const hips = h.getNormalizedBoneNode("hips");
    const spine = h.getNormalizedBoneNode("spine");
    const chest = h.getNormalizedBoneNode("upperChest") || h.getNormalizedBoneNode("chest");
    const head = h.getNormalizedBoneNode("head");
    const lArmU = h.getNormalizedBoneNode("leftUpperArm");
    const lArmL = h.getNormalizedBoneNode("leftLowerArm");
    const rArmU = h.getNormalizedBoneNode("rightUpperArm");
    const rArmL = h.getNormalizedBoneNode("rightLowerArm");
    const lLegU = h.getNormalizedBoneNode("leftUpperLeg");
    const lLegL = h.getNormalizedBoneNode("leftLowerLeg");
    const rLegU = h.getNormalizedBoneNode("rightUpperLeg");
    const rLegL = h.getNormalizedBoneNode("rightLowerLeg");

    // リセット基準
    if (hips) { hips.position.set(0, 0.95, 0); hips.rotation.set(0, 0, 0); }
    if (spine) spine.rotation.set(0, 0, 0);
    if (chest) chest.rotation.set(0, 0, 0);
    if (head) head.rotation.set(0, 0, 0);
    if (lArmU) lArmU.rotation.set(0, 0, -1.25);
    if (lArmL) lArmL.rotation.set(0, 0, 0);
    if (rArmU) rArmU.rotation.set(0, 0, 1.25);
    if (rArmL) rArmL.rotation.set(0, 0, 0);
    if (lLegU) lLegU.rotation.set(0, 0, 0);
    if (lLegL) lLegL.rotation.set(0, 0, 0);
    if (rLegU) rLegU.rotation.set(0, 0, 0);
    if (rLegL) rLegL.rotation.set(0, 0, 0);

    // 呼吸
    if (chest) chest.rotation.x = Math.sin(elapsedSec * 2.1) * 0.025;

    if (mode === "talk") {
      if (head) {
        head.rotation.y = Math.sin(elapsedSec * 1.1) * 0.06;
        head.rotation.x = Math.sin(elapsedSec * 2.2) * 0.03;
      }
    } else if (mode === "wave") {
      if (rArmU) rArmU.rotation.set(0.15, 0, -0.35 + Math.sin(elapsedSec * 6.5) * 0.18);
      if (rArmL) rArmL.rotation.set(0, 0, 1.15);
      if (head) head.rotation.z = -0.05;
    } else if (mode === "present") {
      if (rArmU) rArmU.rotation.set(0.45, 0.35, 0.75);
      if (rArmL) rArmL.rotation.set(-0.35, 0, 0.45);
      if (head) head.rotation.y = 0.06;
    } else if (mode === "walk") {
      const s = Math.sin(elapsedSec * 5.0);
      if (hips) hips.position.y = 0.94 + Math.abs(s) * 0.025;
      if (lLegU) lLegU.rotation.x = s * 0.45;
      if (rLegU) rLegU.rotation.x = -s * 0.45;
      if (lLegL) lLegL.rotation.x = Math.max(0, -s) * 0.45;
      if (rLegL) rLegL.rotation.x = Math.max(0, s) * 0.45;
      if (lArmU) lArmU.rotation.set(-s * 0.35, 0, -1.25);
      if (rArmU) rArmU.rotation.set(s * 0.35, 0, 1.25);
    } else if (mode === "eat") {
      if (hips) hips.position.y = 0.62;
      if (lLegU) lLegU.rotation.x = -1.45;
      if (rLegU) rLegU.rotation.x = -1.45;
      if (lLegL) lLegL.rotation.x = 1.45;
      if (rLegL) rLegL.rotation.x = 1.45;
      // 右手箸上げ反復
      const lift = (Math.sin(elapsedSec * 2.4) + 1) * 0.5;
      if (rArmU) rArmU.rotation.set(0.6 + lift * 0.45, -0.2, 0.95);
      if (rArmL) rArmL.rotation.set(-0.8 - lift * 0.65, -0.3, 0.2);
      if (head) head.rotation.x = 0.08 - lift * 0.08;
    }

    // 表情・まばたき・リップシンク
    if (currentVrm.expressionManager) {
      const em = currentVrm.expressionManager;
      for (const name of ["happy", "relaxed", "surprised", "neutral"]) {
        em.setValue(name, name === activeExpr ? 0.65 : 0);
      }
      em.setValue("blink", blinkVal);
      em.setValue("aa", lipOpenness);
      em.setValue("oh", lipOpenness * 0.35);
    }
    currentVrm.update(dt);
  } else if (builtinRig) {
    const b = builtinRig;
    b.hips.position.y = mode === "eat" ? 0.55 : 0.85;
    b.hips.rotation.set(0, 0, 0);
    b.upperChest.rotation.x = Math.sin(elapsedSec * 2.1) * 0.025;
    b.head.rotation.set(0, Math.sin(elapsedSec * 1.1) * 0.06, 0);
    b.armL.rotation.set(0, 0, 0.12);
    b.armR.rotation.set(0, 0, -0.12);
    b.legL.rotation.set(0, 0, 0);
    b.legR.rotation.set(0, 0, 0);

    if (mode === "wave") {
      b.armR.rotation.z = -2.5 + Math.sin(elapsedSec * 6.5) * 0.25;
    } else if (mode === "present") {
      b.armR.rotation.set(-0.6, 0, -0.6);
    } else if (mode === "walk") {
      const s = Math.sin(elapsedSec * 5.0);
      b.hips.position.y = 0.85 + Math.abs(s) * 0.02;
      b.legL.rotation.x = s * 0.45;
      b.legR.rotation.x = -s * 0.45;
      b.armL.rotation.x = -s * 0.35;
      b.armR.rotation.x = s * 0.35;
    } else if (mode === "eat") {
      b.legL.rotation.x = -1.4;
      b.legR.rotation.x = -1.4;
      const lift = (Math.sin(elapsedSec * 2.4) + 1) * 0.5;
      b.armR.rotation.set(-0.7 - lift * 0.55, 0.2, -0.2);
    }
    b.eyeL.scale.y = 1 - blinkVal * 0.85;
    b.eyeR.scale.y = 1 - blinkVal * 0.85;
    b.mouth.scale.y = 1 + lipOpenness * 3.5;
  }
}

// オーディオ解析（リップシンク）
function updateLipSync() {
  if (!analyser || !isAudioPlaying) {
    lipOpenness = lipOpenness * 0.75;
    return;
  }
  const data = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(data);
  let sum = 0;
  for (let i = 2; i < 28; i++) sum += data[i];
  const avg = sum / 26;
  const target = Math.min(1.0, Math.max(0.0, (avg - 18) / 85));
  lipOpenness = lipOpenness * 0.5 + target * 0.5;
}

// レンダリングループ (背景 + 3Dキャラ + 前景)
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const elapsedSec = isRecordingSeq ? (now - seqStartPerf) / 1000 : now / 1000;
  updateLipSync();
  applyProceduralAnimation(elapsedSec, dt);

  controls.update();
  webglRenderer.render(scene, camera);

  // 合成キャンバスへ描画
  compCtx.clearRect(0, 0, W, H);
  if (bgVideo && bgVideo.readyState >= 2) {
    drawCover(compCtx, bgVideo, W, H);
  } else if (bgImage) {
    drawCover(compCtx, bgImage, W, H);
  } else {
    compCtx.fillStyle = bgColor;
    compCtx.fillRect(0, 0, W, H);
  }

  // 3Dキャラ（バッジは胸ボーンにアタッチ済み）
  compCtx.drawImage(webglRenderer.domElement, 0, 0, W, H);

  // 前景（テーブル・料理等）
  if (fgImage) {
    drawCover(compCtx, fgImage, W, H);
  }

  if (isRecordingSeq) {
    const durTotal =
      parseFloat(document.getElementById("seq-dur1").value || "5") +
      parseFloat(document.getElementById("seq-dur2").value || "5");
    document.getElementById("rec-timer").textContent = `${elapsedSec.toFixed(1)}s / ${durTotal.toFixed(1)}s`;
  }
}

function drawCover(ctx, media, cw, ch) {
  const mw = media.videoWidth || media.naturalWidth || media.width;
  const mh = media.videoHeight || media.naturalHeight || media.height;
  if (!mw || !mh) return;
  const scale = Math.max(cw / mw, ch / mh);
  const dw = mw * scale;
  const dh = mh * scale;
  ctx.drawImage(media, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
}

// イベント結線
function initEvents() {
  const dropZone = document.getElementById("vrm-drop-zone");
  const fileInp = document.getElementById("vrm-file-input");

  dropZone.addEventListener("click", () => fileInp.click());
  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    const f = e.dataTransfer.files[0];
    if (f) {
      const url = URL.createObjectURL(f);
      loadVrmFromUrl(url, f.name).catch((err) => setStatus(`VRM読込エラー: ${err.message}`));
    }
  });
  fileInp.addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (f) {
      const url = URL.createObjectURL(f);
      loadVrmFromUrl(url, f.name).catch((err) => setStatus(`VRM読込エラー: ${err.message}`));
    }
  });

  document.getElementById("btn-load-sample-vrm").addEventListener("click", async () => {
    for (const url of SAMPLE_VRM_URLS) {
      try {
        await loadVrmFromUrl(url, "公式サンプルVRM");
        return;
      } catch {
        // try next mirror
      }
    }
    setStatus("サンプルVRMの取得に失敗したため、内蔵テスト3Dモデルを読み込みました。");
    loadBuiltinTestAvatar();
  });

  document.getElementById("btn-load-builtin-avatar").addEventListener("click", loadBuiltinTestAvatar);

  // バッジ追加・画像読込
  document.getElementById("btn-add-badge-slot").addEventListener("click", () => {
    const idx = badgeSlots.length + 1;
    badgeSlots.push({
      id: `badge_${Date.now()}`,
      label: `追加バッジ/ロゴ #${idx}`,
      boneName: "upperChest",
      x: -0.075,
      y: 0.03,
      z: 0.115,
      scale: 0.075,
      rotX: 0,
      rotY: -0.18,
      rotZ: 0,
      visible: true,
      texture: null,
      mesh: null,
      thumbUrl: ""
    });
    rebuildBadgeMeshes();
    renderBadgeListUI();
  });

  document.getElementById("badge-file-input").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f || !pendingBadgeSlotId) return;
    const slot = badgeSlots.find((s) => s.id === pendingBadgeSlotId);
    if (!slot) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        slot.texture = tex;
        slot.thumbUrl = reader.result;
        slot.visible = true;
        rebuildBadgeMeshes();
        renderBadgeListUI();
        setStatus(`バッジ「${slot.label}」を3D胸ボーンに固定マウントしました。`);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(f);
    e.target.value = "";
  });

  // 背景/前景
  document.getElementById("bg-file-input").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    if (f.type.startsWith("video/")) {
      const v = document.createElement("video");
      v.src = url;
      v.loop = true;
      v.muted = true;
      v.playsInline = true;
      v.play();
      bgVideo = v;
      bgImage = null;
    } else {
      const im = new Image();
      im.onload = () => {
        bgImage = im;
        bgVideo = null;
      };
      im.src = url;
    }
    setStatus(`背景「${f.name}」を設定しました。`);
  });

  document.getElementById("btn-clear-bg").addEventListener("click", () => {
    bgImage = null;
    bgVideo = null;
  });
  document.getElementById("bg-color-input").addEventListener("input", (e) => {
    bgColor = e.target.value || "#1e293b";
  });
  document.getElementById("fg-file-input").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const im = new Image();
    im.onload = () => { fgImage = im; };
    im.src = URL.createObjectURL(f);
  });
  document.getElementById("btn-clear-fg").addEventListener("click", () => { fgImage = null; });

  // カメラプリセット
  document.querySelectorAll(".cam-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.cam;
      if (p === "full") {
        camera.position.set(0, 1.28, 2.55);
        controls.target.set(0, 0.92, 0);
      } else if (p === "upper") {
        camera.position.set(0, 1.32, 1.55);
        controls.target.set(0, 1.18, 0);
      } else if (p === "bust") {
        camera.position.set(0, 1.44, 0.95);
        controls.target.set(0, 1.36, 0);
      } else if (p === "angle") {
        camera.position.set(0.85, 1.35, 1.95);
        controls.target.set(0, 1.05, 0);
      }
      controls.update();
    });
  });

  document.getElementById("motion-select").addEventListener("change", (e) => { activeMotion = e.target.value; });
  document.getElementById("expr-select").addEventListener("change", (e) => { activeExpr = e.target.value; });
  document.getElementById("char-rot-y").addEventListener("input", (e) => {
    const deg = parseFloat(e.target.value);
    document.getElementById("val-char-rot").textContent = `${deg}°`;
    rootGroup.rotation.y = (deg * Math.PI) / 180;
  });

  // VOICEVOXローカル生成
  document.getElementById("btn-vv-synth").addEventListener("click", async () => {
    const text = document.getElementById("vv-text").value.trim();
    const speaker = document.getElementById("vv-speaker").value || "8";
    if (!text) return;
    setStatus("ローカルVOICEVOX (127.0.0.1:50021) で音声を生成中...");
    try {
      const qRes = await fetch(`http://127.0.0.1:50021/audio_query?text=${encodeURIComponent(text)}&speaker=${speaker}`, { method: "POST" });
      if (!qRes.ok) throw new Error(`audio_query HTTP ${qRes.status}`);
      const query = await qRes.json();
      const sRes = await fetch(`http://127.0.0.1:50021/synthesis?speaker=${speaker}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query)
      });
      if (!sRes.ok) throw new Error(`synthesis HTTP ${sRes.status}`);
      const buf = await sRes.arrayBuffer();
      await decodeLoadedAudio(buf, `VOICEVOX (${speaker})`);
    } catch (err) {
      setStatus(`VOICEVOX接続失敗 (${err.message})。WAV/MP3ファイルを直接読み込むこともできます。`);
    }
  });

  document.getElementById("audio-file-input").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    await decodeLoadedAudio(await f.arrayBuffer(), f.name);
  });

  document.getElementById("btn-play-audio").addEventListener("click", () => startAudioPlayback(0));
  document.getElementById("btn-stop-audio").addEventListener("click", stopAudioPlayback);
  document.getElementById("btn-export-video").addEventListener("click", startSequenceRecording);
}

async function decodeLoadedAudio(arrayBuf, label) {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  currentAudioBuffer = await audioCtx.decodeAudioData(arrayBuf.slice(0));
  document.getElementById("audio-status").textContent = `読込済み: ${label} (${currentAudioBuffer.duration.toFixed(1)}秒)`;
  setStatus(`音声「${label}」を読み込みました。口パクテストや動画書き出しが可能です。`);
}

function startAudioPlayback(delaySec = 0) {
  if (!currentAudioBuffer) return;
  stopAudioPlayback();
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();

  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  audioDestNode = audioCtx.createMediaStreamDestination();

  audioSourceNode = audioCtx.createBufferSource();
  audioSourceNode.buffer = currentAudioBuffer;
  audioSourceNode.connect(analyser);
  analyser.connect(audioCtx.destination);
  analyser.connect(audioDestNode);

  audioSourceNode.onended = () => { isAudioPlaying = false; };
  audioSourceNode.start(audioCtx.currentTime + delaySec);
  isAudioPlaying = true;
}

function stopAudioPlayback() {
  if (audioSourceNode) {
    try { audioSourceNode.stop(); } catch {}
    audioSourceNode.disconnect();
    audioSourceNode = null;
  }
  isAudioPlaying = false;
}

function startSequenceRecording() {
  if (isRecordingSeq) return;
  const dur1 = parseFloat(document.getElementById("seq-dur1").value || "5");
  const dur2 = parseFloat(document.getElementById("seq-dur2").value || "5");
  const totalMs = Math.max(1000, (dur1 + dur2) * 1000);

  const canvasStream = compCanvas.captureStream(30);
  if (currentAudioBuffer) {
    startAudioPlayback(dur1);
    if (audioDestNode) {
      for (const track of audioDestNode.stream.getAudioTracks()) {
        canvasStream.addTrack(track);
      }
    }
  }

  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : "video/webm";
  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: 6000000
  });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = () => {
    isRecordingSeq = false;
    stopAudioPlayback();
    document.getElementById("rec-indicator").classList.remove("active");
    const blob = new Blob(chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.getElementById("download-video-link");
    link.href = url;
    document.getElementById("export-result").style.display = "block";
    setStatus(`動画書き出し完了（${(blob.size / (1024 * 1024)).toFixed(2)} MB）`);
  };

  isRecordingSeq = true;
  seqStartPerf = performance.now();
  document.getElementById("rec-indicator").classList.add("active");
  document.getElementById("export-result").style.display = "none";
  recorder.start(200);
  setStatus(`録画中... (${(totalMs / 1000).toFixed(1)}秒)`);

  setTimeout(() => {
    if (recorder.state === "recording") recorder.stop();
  }, totalMs);
}

// 外部レンダリング／自動化API
window.__vrmStudioApi = {
  loadVrmFromUrl,
  loadBuiltinTestAvatar,
  setMotion: (m) => { activeMotion = m; },
  setExpr: (e) => { activeExpr = e; },
  setLipOpenness: (v) => { lipOpenness = v; },
  setCharRotDeg: (deg) => { rootGroup.rotation.y = (deg * Math.PI) / 180; },
  setCamera: (px, py, pz, tx, ty, tz) => {
    camera.position.set(px, py, pz);
    controls.target.set(tx, ty, tz);
    controls.update();
  },
  setBadgeImageUrl: (slotIdx, url, opts = {}) => new Promise((resolve, reject) => {
    const slot = badgeSlots[slotIdx];
    if (!slot) return reject(new Error("Invalid badge slot"));
    Object.assign(slot, opts);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      slot.texture = tex;
      slot.thumbUrl = url;
      slot.visible = true;
      rebuildBadgeMeshes();
      renderBadgeListUI();
      resolve(true);
    };
    img.onerror = reject;
    img.src = url;
  }),
  setBgImageUrl: (url) => new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { bgImage = img; bgVideo = null; resolve(true); };
    img.onerror = reject;
    img.src = url;
  }),
  renderFrameAt: (elapsedSec, dt = 1 / 24) => {
    applyProceduralAnimation(elapsedSec, dt);
    controls.update();
    webglRenderer.render(scene, camera);
    compCtx.clearRect(0, 0, W, H);
    if (bgImage) {
      drawCover(compCtx, bgImage, W, H);
    } else {
      compCtx.fillStyle = bgColor;
      compCtx.fillRect(0, 0, W, H);
    }
    compCtx.drawImage(webglRenderer.domElement, 0, 0, W, H);
    if (fgImage) drawCover(compCtx, fgImage, W, H);
    return compCanvas.toDataURL("image/jpeg", 0.92);
  }
};

// 初期化
createDefaultBadgeSlots();
renderBadgeListUI();
initEvents();
loadBuiltinTestAvatar();
requestAnimationFrame(animate);

