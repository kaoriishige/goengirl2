import { api, el, storeLink } from "./client.mjs";
let next = "",
  busy = false,
  stamps = [];
const status = document.querySelector("#history-status"),
  more = document.querySelector("#more"),
  region = document.querySelector("#stamp-region");
function recordDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "日時情報なし"
    : date.toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
}
function renderStamps() {
  const target = document.querySelector("#stamps");
  target.replaceChildren();
  const visible = stamps.filter(
    (s) => !region.value || s.region === region.value,
  );
  document.querySelector("#stamp-progress").textContent =
    (region.value || "すべての地域") +
    "：訪問 " +
    visible.length +
    "店舗 ／ 全体 " +
    stamps.length +
    "店舗";
  for (const s of visible) {
    const row = el("p");
    row.append(
      el(
        "a",
        "✿ " +
          (s.storeId || s.store_id || s.id) +
          " ／ " +
          (s.region || "") +
          " ／ " +
          recordDate(s.firstVisitedAt || s.visited_at || s.created_at),
        { href: storeLink(s.storeId || s.store_id || s.id) },
      ),
    );
    target.append(row);
  }
}
region.onchange = renderStamps;
async function load() {
  if (busy) return;
  busy = true;
  try {
    const result = await api(
      "/history" + (next ? "?after=" + encodeURIComponent(next) : ""),
    );
    document.querySelector("#balance").textContent = result.points;
    stamps = result.stamps;
    const selected = region.value;
    region.replaceChildren(el("option", "すべて", { value: "" }));
    for (const name of [
      ...new Set(stamps.map((s) => s.region).filter(Boolean)),
    ])
      region.append(el("option", name, { value: name }));
    region.value = selected;
    renderStamps();
    for (const h of result.history) {
      const row = el("article", undefined, { class: "history-row" });
      row.append(
        el("a", h.storeId || h.store_id || "ポイント記録", {
          href:
            h.storeId || h.store_id
              ? storeLink(h.storeId || h.store_id)
              : "history.html",
        }),
        el(
          "p",
          "+" +
            (h.amount || h.awardedPoints || 0) +
            "P ／ " +
            recordDate(h.verifiedAt || h.created_at || h.createdAt),
        ),
      );
      document.querySelector("#history").append(row);
    }
    next = result.next;
    more.hidden = !next;
    status.textContent =
      "訪問スタンプ " +
      result.stamps.length +
      "件。ポイントとスタンプは別に記録しています。";
  } catch (e) {
    status.textContent =
      e.message + "。会員ページでログインしてから再読み込みしてください。";
  } finally {
    busy = false;
  }
}
more.onclick = load;
window.GoenFirebase?.auth?.onAuthStateChanged(() => {
  document.querySelector("#history").replaceChildren();
  next = "";
  load();
});
if (!window.GoenFirebase?.auth) load();
