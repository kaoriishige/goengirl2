import { api, renderVideos } from "./client.mjs";
const sid = new URLSearchParams(location.search).get("id"),
  status = document.querySelector("#video-status"),
  list = document.querySelector("#video-list"),
  more = document.querySelector("#more");
let next = "",
  loaded = [];
async function load() {
  more.disabled = true;
  try {
    const [s, result] = await Promise.all([
      api("/stores/" + encodeURIComponent(sid)),
      api(
        "/stores/" +
          encodeURIComponent(sid) +
          "/videos?sort=" +
          document.querySelector("#video-sort").value +
          (next ? "&after=" + encodeURIComponent(next) : ""),
      ),
    ]);
    document.querySelector("#video-title").textContent =
      s.name + "｜GO縁動画ライブラリー";
    document.querySelector("#back-store").href =
      "store.html?id=" + encodeURIComponent(sid);
    loaded.push(...result.videos);
    next = result.next;
    more.hidden = !next;
    status.textContent = result.reviewRequired
      ? "店舗区分の変更に伴い、運営による掲載動画の確認が必要です。"
      : s.storeType === "panel"
        ? "掲載件数に上限はありません。20件ずつ読み込みます。"
        : "紹介動画は最大3本。繰り返し閲覧できます。";
    render();
  } catch (e) {
    status.textContent = e.message;
  } finally {
    more.disabled = false;
  }
}
function render() {
  const items = [...loaded];
  if (document.querySelector("#video-sort").value === "new")
    items.sort((a, b) =>
      String(b.publishedAt).localeCompare(String(a.publishedAt)),
    );
  else items.sort((a, b) => a.displayOrder - b.displayOrder);
  list.replaceChildren();
  renderVideos(list, items);
}
more.onclick = load;
document.querySelector("#video-sort").onchange = () => {
  next = "";
  loaded = [];
  list.replaceChildren();
  load();
};
load();
