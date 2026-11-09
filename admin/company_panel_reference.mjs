import { api } from "../goen-map/client.mjs";
const $ = selector => document.querySelector(selector);
const panelFile = $("#company-reference-file");
const panelCanvas = $("#company-reference-preview");
const panelContext = panelCanvas.getContext("2d");
const panelHint = $("#company-reference-status");
const maxPanelDataLength = 1200000;
let panelData, panelGeneration = 0;
panelFile.onchange = async () => {
  const generation = ++panelGeneration;
  panelData = null;
  panelCanvas.hidden = true;
  panelHint.textContent = "店舗ロゴとご縁ガールロゴが入った完成画像を選んでください。";
  const file = panelFile.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png"].includes(file.type)) {
    panelHint.textContent = "JPEGまたはPNGを選択してください。";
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
    panelContext.drawImage(image, 0, 0, panelCanvas.width, panelCanvas.height);
    for (const quality of [.86, .76, .66, .56, .46, .36]) {
      const compressed = panelCanvas.toDataURL("image/jpeg", quality);
      if (compressed.length <= maxPanelDataLength) {
        panelData = compressed;
        break;
      }
    }
    if (!panelData) {
      panelHint.textContent = "画像を登録できる容量まで自動調整できませんでした。";
      return;
    }
    panelCanvas.hidden = false;
    panelHint.textContent = "完成パネル画像を自動調整しました。店舗情報と一緒に登録できます。";
  } catch {
    if (generation === panelGeneration) panelHint.textContent = "画像を読み込めませんでした。";
  } finally {
    URL.revokeObjectURL(url);
  }
};

window.companyPanelReference = {
  reset() {
    panelFile.value = "";
    panelFile.onchange();
  },
  async showSavedStatus(id) {
    this.reset();
    const generation = panelGeneration;
    panelHint.textContent = "完成パネルの登録状態を確認しています…";
    try {
      const result = await api("/admin/stores/" + encodeURIComponent(id));
      if (generation !== panelGeneration) return;
      panelHint.textContent = result.panelReady
        ? "完成パネル画像は登録済みです。差し替える場合だけ新しい画像を選んでください。"
        : "完成パネル画像は未登録です。登録する画像を選んでください。";
    } catch {
      if (generation === panelGeneration) panelHint.textContent =
        "登録状態を確認できませんでした。差し替える場合は画像を選んでください。";
    }
  },
  selected: () => !!panelFile.files.length,
  validate() {
    if (!panelData) throw Error("完成パネル画像を選択してください。");
  },
  async save(id, company) {
    this.validate();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    try {
      await api("/admin/stores/" + encodeURIComponent(id) + "/panel-image", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          image: panelData,
          registration: { name: company.name, address: company.address, category: company.industry },
        }),
      });
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error("画像の送信結果を確認できませんでした。時間をおいて再試行してください。");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
    this.reset();
  },
};
