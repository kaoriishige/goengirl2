// Synthetic local-only locations. Never publish these as real businesses.
export function fixture() {
  const out = {};
  for (const [i, type] of ["panel", "referral", "panel"].entries()) {
    const id = "DEMO_" + i;
    out["stores/" + id] = {
      name: "【架空・開発用】栃木スポット " + (i + 1),
      address: "栃木県（位置はテスト用）",
      category: i === 1 ? "カフェ" : "ホテル",
    };
    out["map_store_settings/" + id] = {
      sourceCollection: "stores",
      storeType: type,
      status: "published",
      latitude: 36.96 + i * 0.007,
      longitude: 139.98 + i * 0.01,
      region: "栃木県",
      publicDescription:
        "これはローカル検証用の架空店舗です。実際の店舗情報ではありません。",
      mainImageUrl: "",
      characterIconUrl: type === "panel" ? "/assets/karino-milk.png" : "",
      characterName: type === "panel" ? "狩野みるく" : "",
      wallpaperUrl: type === "panel" ? "/assets/touch/milk-moo.webp" : "",
      videoCount: 0,
      checkinEnabled: false,
    };
  }
  return out;
}
