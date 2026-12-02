window.prepareMapEntrancePhoto = async function (file, { portrait = false } = {}) {
  if (!file) return null;
  if (!file.size || file.size > 10 * 1024 * 1024)
    throw new Error("正面入口写真は10MB以内の画像を選択してください。");

  // Some phone file pickers omit or mislabel the MIME type.
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = String.fromCharCode(...header);
  let type = "";
  if (header[0] === 255 && header[1] === 216 && header[2] === 255) type = "image/jpeg";
  else if (header[0] === 137 && ascii.slice(1, 8) === "PNG\r\n\x1a\n") type = "image/png";
  else if (ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP") type = "image/webp";
  if (!type) throw new Error("正面入口写真はJPEG・PNG・WebP形式で保存してください。");

  const photo = file.type === type ? file : file.slice(0, file.size, type);
  const url = URL.createObjectURL(photo);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("正面入口写真を開けませんでした。画像ファイルをご確認ください。"));
      img.src = url;
    });
    const { naturalWidth: width, naturalHeight: height } = image;
    const ratio = portrait ? 9 / 16 : 16 / 9;
    let finalPhoto = photo;
    if (!height || Math.abs((width / height) / ratio - 1) > 0.01) {
      const targetW = portrait ? 900 : 1600;
      const targetH = portrait ? 1600 : 900;
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      const scale = Math.max(targetW / width, targetH / height);
      const drawW = width * scale;
      const drawH = height * scale;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(image, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
      finalPhoto = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error("写真の自動調整に失敗しました。")),
          "image/jpeg",
          0.86
        );
      });
    }
    return { _upload_id: window.SpotMediaStore.stageOriginal(finalPhoto) };
  } finally {
    URL.revokeObjectURL(url);
  }
};
