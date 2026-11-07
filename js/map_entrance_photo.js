window.prepareMapEntrancePhoto = async function (file) {
  if (!file) return null;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error("正面入口写真はJPEG・PNG・WebPの10MB以内で選択してください。");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (Math.abs(image.naturalWidth - image.naturalHeight * 16 / 9) > 2)
      throw new Error("正面入口写真は横16:縦9に調整してください（推奨1600×900px）。");
    return { _upload_id: window.SpotMediaStore.stageOriginal(file) };
  } finally {
    URL.revokeObjectURL(url);
  }
};
