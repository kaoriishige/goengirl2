import { config } from "./config.js";
export async function api(path, options = {}) {
  const user = window.GoenFirebase?.auth?.currentUser;
  const token = user ? await user.getIdToken() : null;
  const r = await fetch(config.apiBase + path, {
    ...options,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const body = await r
    .json()
    .catch(() => ({ error: "サーバーに接続できません" }));
  if (!r.ok) throw Error(body.error || "処理に失敗しました");
  return body;
}
export function el(tag, text, attrs = {}) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  for (const [k, v] of Object.entries(attrs))
    if (v !== undefined) node.setAttribute(k, v);
  return node;
}
export function image(src, alt, className = "") {
  if (!src) return null;
  const img = el("img", undefined, {
    src,
    alt,
    loading: "lazy",
    class: className,
  });
  return img;
}
export const storeLink = (id) => "store.html?id=" + encodeURIComponent(id);
const MOBILE_STORE_IDS = new Set(["C005", "C006"]);
const MOBILE_STORE_NAME_RE = /那須らいず|那須ライズ|那須山千春/;
export function isMobileStore(store) {
  if (!store) return false;
  if (store.isMobileStore === true || store.hideFromMap === true) return true;
  if (MOBILE_STORE_IDS.has(String(store.storeId || ""))) return true;
  const name = String(store.name || "");
  const category = String(store.category || "");
  return MOBILE_STORE_NAME_RE.test(name) || category.includes("移動店舗");
}
export function pointsLabel(store) {
  return store.storeType === "panel"
    ? "初回300P・その後は各店舗1日1回100P"
    : "各店舗の初回チェックイン50P";
}
export function renderVideos(target, videos, { inline = false } = {}) {
  for (const v of videos) {
    const card = el("article"),
      heading = el("h3", v.title);
    if (!inline) card.append(heading);
    if (inline) {
      target.classList.add("store-video-gallery");
      const open = el("button", undefined, {
        type: "button", class: "store-video-thumb", "aria-label": v.title + "を拡大して再生",
      });
      if (v.thumbnailUrl) open.append(image(v.thumbnailUrl, ""));
      if (!v.thumbnailUrl) open.append(el("span", "▶", { "aria-hidden": "true" }));
      open.onclick = () => openStoreVideo(v, open);
      card.prepend(open);
      target.append(card);
      continue;
    }
    if (v.thumbnailUrl) {
      const img = image(v.thumbnailUrl, v.title + "のサムネイル");
      img.style.width = "100%";
      card.append(img);
    }
    const play = el("button", "動画を再生");
    play.addEventListener("click", () => {
      if (v.provider === "youtube") {
        const frame = el("iframe", undefined, {
          src: v.videoUrl,
          title: v.title,
          allow: "fullscreen; picture-in-picture",
          allowfullscreen: "",
          loading: "lazy",
          referrerpolicy: "strict-origin-when-cross-origin",
        });
        play.replaceWith(frame);
      } else {
        const video = el("video", undefined, {
          src: v.videoUrl,
          controls: "",
          playsinline: "",
          preload: "metadata",
        });
        const feedback = el("p", "", { role: "status" });
        const fallback = el("a", "別画面で動画を開く", {
          href: v.videoUrl, target: "_blank", rel: "noopener noreferrer",
        });
        fallback.hidden = true;
        video.addEventListener("error", () => {
          feedback.textContent = "動画を再生できませんでした。別画面でお試しください。";
          fallback.hidden = false;
        });
        play.replaceWith(video, feedback, fallback);
        video.play().catch(() => {
          if (video.error) return;
          feedback.textContent = "動画の再生ボタンを押してください。";
          fallback.hidden = false;
        });
        video.addEventListener("playing", () => { feedback.textContent = ""; });
      }
    });
    card.append(
      el("p", v.description || ""),
      el(
        "small",
        v.publishedAt
          ? new Date(v.publishedAt).toLocaleDateString("ja-JP")
          : "",
      ),
      play,
    );
    target.append(card);
  }
}

function openStoreVideo(video, trigger) {
  const dialog = el("dialog", undefined, { class: "store-video-dialog", "aria-label": video.title });
  const close = el("button", "閉じる", { type: "button", autofocus: "" });
  const toolbar = el("div", undefined, { class: "store-video-toolbar" });
  toolbar.append(close);
  dialog.append(toolbar);
  let player;
  let frame;
  const stop = () => {
    if (player) {
      player.pause();
      player.removeAttribute("src");
      player.load();
      player = undefined;
    }
    frame?.remove();
  };
  close.onclick = () => {
    stop();
    dialog.close();
  };
  if (video.provider === "youtube") {
    const url = new URL(video.videoUrl);
    url.searchParams.set("autoplay", "1");
    frame = el("iframe", undefined, {
      src: url.href, title: video.title, allow: "autoplay; fullscreen; picture-in-picture",
      allowfullscreen: "", referrerpolicy: "strict-origin-when-cross-origin",
    });
    dialog.append(frame);
  } else {
    player = el("video", undefined, {
      src: video.videoUrl, controls: "", playsinline: "", poster: video.thumbnailUrl || undefined,
    });
    const status = el("p", "", { role: "status" });
    const fallback = el("a", "別画面で動画を開く", {
      href: video.videoUrl, target: "_blank", rel: "noopener noreferrer",
    });
    fallback.hidden = true;
    player.addEventListener("error", () => {
      status.textContent = "動画を読み込めませんでした。";
      fallback.hidden = false;
    });
    dialog.append(player, status, fallback);
  }
  dialog.addEventListener("close", () => {
    stop();
    dialog.remove();
    trigger.focus();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  player?.play().catch(() => {});
}
