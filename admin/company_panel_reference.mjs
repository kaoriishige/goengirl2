import { api } from "../goen-map/client.mjs";
const $ = selector => document.querySelector(selector);
const panelFile = $("#company-reference-file");
const panelCanvas = $("#company-reference-preview");
const panelContext = panelCanvas.getContext("2d");
const panelHint = $("#company-reference-status");
let panelPreview, panelData, panelCorner, logoRegions = [], panelGeneration = 0;

function drawPanelRegions() {
  if (!panelPreview) return;
  panelContext.drawImage(panelPreview, 0, 0, panelCanvas.width, panelCanvas.height);
  logoRegions.forEach(([x, y, w, h], index) => {
    panelContext.strokeStyle = index ? "#00c4ff" : "#ffcc00";
    panelContext.lineWidth = 5;
    panelContext.strokeRect(x * panelCanvas.width, y * panelCanvas.height,
      w * panelCanvas.width, h * panelCanvas.height);
  });
}
function clearPanelRegions() {
  panelCorner = null;
  logoRegions = [];
  drawPanelRegions();
  panelHint.textContent = "店舗ロゴを囲む四角形の対角を指定してください。";
}
$("#company-reference-reset").onclick = clearPanelRegions;
panelFile.onchange = async () => {
  const generation = ++panelGeneration;
  panelData = panelPreview = null;
  panelCanvas.hidden = true;
  clearPanelRegions();
  const file = panelFile.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 16000000) {
    panelHint.textContent = "16MB以下のJPEGまたはPNGを選択してください。";
    return;
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (generation !== panelGeneration) return;
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    panelCanvas.width = Math.max(1, Math.round(image.width * scale));
    panelCanvas.height = Math.max(1, Math.round(image.height * scale));
    panelPreview = image;
    drawPanelRegions();
    panelData = panelCanvas.toDataURL("image/jpeg", .86);
    panelCanvas.hidden = false;
  } catch {
    if (generation === panelGeneration) panelHint.textContent = "画像を読み込めませんでした。";
  } finally {
    URL.revokeObjectURL(url);
  }
};
panelCanvas.onclick = event => {
  if (!panelData || logoRegions.length === 2) return;
  const bounds = panelCanvas.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
  if (!panelCorner) {
    panelCorner = [x, y];
    panelHint.textContent = "同じロゴの反対側の角を押してください。";
    return;
  }
  const [left, top] = panelCorner;
  panelCorner = null;
  const width = Math.abs(x-left), height = Math.abs(y-top);
  if (width < .02 || height < .02) {
    panelHint.textContent = "範囲が小さすぎます。対角を指定し直してください。";
    return;
  }
  logoRegions.push([Math.min(x,left), Math.min(y,top), width, height]);
  drawPanelRegions();
  panelHint.textContent = logoRegions.length === 2
    ? "二つの範囲を指定しました。パネル画像を登録できます。"
    : "ご縁ガールロゴを囲む四角形の対角を指定してください。";
};

window.companyPanelReference = {
  reset() {
    panelFile.value = "";
    panelFile.onchange();
  },
  selected: () => !!panelFile.files.length,
  validate() {
    if (!panelData || logoRegions.length !== 2) throw Error("完成パネル画像と二つのロゴ範囲を指定してください。");
    if (panelData.length > 1200000) throw Error("完成パネル画像の容量が大きすぎます。");
  },
  async save(id) {
    this.validate();
    await api("/admin/stores/" + encodeURIComponent(id) + "/panel-image", {
      method: "POST", body: JSON.stringify({ image: panelData, logoRegions }),
    });
    this.reset();
  },
};
