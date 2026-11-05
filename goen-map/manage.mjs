import { api, el } from "./client.mjs";
const $ = (s) => document.querySelector(s),
  form = $("#store-form"),
  status = $("#manage-status");
let sourceNext = "",
  videoNext = "";
const sid = () => form.elements.storeId.value.trim();
async function run(fn) {
  try {
    await fn();
  } catch (e) {
    status.textContent = e.message;
  }
}
async function sources(append = false) {
  const result = await api(
    "/admin/sources?type=" +
      $("#source-type").value +
      (append && sourceNext ? "&after=" + sourceNext : ""),
  );
  if (!append) $("#sources").replaceChildren();
  for (const s of result.sources) {
    const button = el("button", s.name + " ／ " + s.storeId);
    button.style.margin = "5px";
    button.onclick = () =>
      run(async () => {
        form.elements.storeId.value = s.storeId;
        form.elements.sourceCollection.value =
          $("#source-type").value === "panel"
            ? "stores"
            : "shared_network_spots";
        try {
          const setting = await api("/admin/stores/" + sid());
          for (const [key, value] of Object.entries(setting)) {
            const input = form.elements.namedItem(key);
            if (input) {
              if (input.type === "checkbox") input.checked = value === true;
              else
                input.value = Array.isArray(value)
                  ? value.join("\n")
                  : (value ?? "");
            }
          }
        } catch {
          status.textContent =
            "既存店舗を選択しました。地図の公開設定を入力してください。";
        }
        videoNext = "";
        $("#manage-videos").replaceChildren();
        await videos();
      });
    $("#sources").append(button);
  }
  sourceNext = result.next;
  $("#more-sources").hidden = !sourceNext;
  status.textContent = "台帳を取得しました。";
}
$("#load-sources").onclick = () => run(() => sources());
$("#more-sources").onclick = () => run(() => sources(true));
form.onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const data = Object.fromEntries(new FormData(form));
    for (const key of ["galleryImages", "socialLinks", "features"])
      data[key] = String(data[key] || "")
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
    for (const key of ["checkinEnabled", "downgradeAcknowledged"])
      data[key] = form.elements[key].checked;
    const result = await api("/admin/stores/" + sid(), {
      method: "PUT",
      body: JSON.stringify(data),
    });
    status.textContent = "公開設定を保存しました：" + result.status;
  });
};
async function videos() {
  const data = await api(
    "/admin/stores/" +
      sid() +
      "/videos" +
      (videoNext ? "?after=" + videoNext : ""),
  );
  for (const v of data.videos) {
    const row = el("div"),
      edit = el("button", "編集"),
      remove = el("button", "削除");
    row.append(el("p", v.title));
    edit.onclick = () => {
      for (const [key, value] of Object.entries(v)) {
        const input = $("#video-form").elements.namedItem(key);
        if (input) input.value = value;
      }
      $("#video-form").elements.videoId.value = v.id;
    };
    remove.onclick = () =>
      run(async () => {
        if (!confirm("この動画の掲載を削除しますか？")) return;
        await api("/admin/stores/" + sid() + "/videos/" + v.id, {
          method: "DELETE",
        });
        row.remove();
        status.textContent = "掲載を削除しました。";
      });
    row.append(edit, remove);
    $("#manage-videos").append(row);
  }
  videoNext = data.next;
  $("#more-videos").hidden = !videoNext;
  $("#video-count").textContent =
    data.limitPolicy === 3
      ? "紹介店：最大3本（再生回数は無制限）"
      : "設置店：掲載件数に上限なし";
}
$("#more-videos").onclick = () => run(videos);
$("#video-form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const data = Object.fromEntries(new FormData(e.target)),
      vid = data.videoId;
    await api(
      "/admin/stores/" +
        sid() +
        "/videos" +
        (vid ? "/" + encodeURIComponent(vid) : ""),
      { method: vid ? "PUT" : "POST", body: JSON.stringify(data) },
    );
    status.textContent = "動画を保存しました。";
    videoNext = "";
    $("#manage-videos").replaceChildren();
    await videos();
  });
};
async function qr(disable) {
  const result = await api("/admin/stores/" + sid() + "/qr", {
    method: "POST",
    body: JSON.stringify({ disable }),
  });
  $("#qr-output").textContent = result.url || "QRを無効化しました。";
  $("#qr-canvas").replaceChildren();
  if (result.url && window.QRCode)
    new window.QRCode($("#qr-canvas"), {
      text: result.url,
      width: 256,
      height: 256,
    });
}
$("#rotate-qr").onclick = () => run(() => qr(false));
$("#disable-qr").onclick = () => run(() => qr(true));
$("#panel-form").onsubmit = (e) => {
  e.preventDefault();
  run(async () => {
    const data = Object.fromEntries(new FormData(e.target));
    data.logoRegions = JSON.parse(data.logoRegions);
    await api("/admin/stores/" + sid() + "/panel", {
      method: "POST",
      body: JSON.stringify(data),
    });
    status.textContent = "非公開パネルの参照を登録しました。";
  });
};
window.GoenFirebase?.auth?.onAuthStateChanged(
  (user) =>
    (status.textContent = user
      ? "ログイン済み。台帳を選択してください。"
      : "運営ログインが必要です。"),
);

async function editor(enabled) {
  await api("/admin/stores/" + sid() + "/owners", {
    method: "POST",
    body: JSON.stringify({ uid: $("#editor-uid").value.trim(), enabled }),
  });
  status.textContent = enabled
    ? "この店舗の編集権限を付与しました。"
    : "この店舗の編集権限を解除しました。";
}
$("#grant-editor").onclick = () => run(() => editor(true));
$("#revoke-editor").onclick = () => run(() => editor(false));
