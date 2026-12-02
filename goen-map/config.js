// Public map configuration. MapTiler key must be browser/domain restricted.
export const config = Object.freeze({
  provider: "openfreemap",
  maptilerKey: "",
  apiBase: "/api/goen-map",
  style: "/goen-map/style.json",
  initialCenter: [140.0176, 36.9333],
  initialZoom: 16.55,
});
export const regions = [
  "東京都",
  "神奈川県",
  "千葉県",
  "埼玉県",
  "茨城県",
  "栃木県",
  "群馬県",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
];
