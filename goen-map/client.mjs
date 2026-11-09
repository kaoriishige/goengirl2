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
export function pointsLabel(store) {
  return store.storeType === "panel"
    ? "初回300P・その後は各店舗1日1回100P"
    : "各店舗の初回チェックイン50P";
}
export function renderVideos(target, videos, { inline = false } = {}) {
  for (const v of videos) {
    const card = el("article"),
      heading = el("h3", v.title);
    card.append(heading);
    if (inline && v.provider !== "youtube") {
      const video = el("video", undefined, {
        src: v.videoUrl,
        playsinline: "",
        preload: "none",
        "aria-label": v.title,
        ...(v.thumbnailUrl ? { poster: v.thumbnailUrl } : {}),
      });
      const fallback = el("a", "再生できない場合は別画面で開く", {
        href: v.videoUrl, target: "_blank", rel: "noopener noreferrer",
      });
      const preview = el("div", undefined, { class: "inline-video-preview" });
      const play = el("button", "▶ 再生", { type: "button", "aria-label": v.title + "を再生" });
      const status = el("p", "", { role: "status" });
      let timer;
      const failed = () => {
        clearTimeout(timer);
        play.disabled = false;
        play.textContent = "▶ 再試行";
        status.textContent = "動画を読み込めませんでした。再試行するか、別画面でお試しください。";
        fallback.hidden = false;
      };
      fallback.hidden = true;
      video.addEventListener("error", failed);
      video.addEventListener("playing", () => {
        clearTimeout(timer);
        video.controls = true;
        play.hidden = true;
        status.textContent = "";
        fallback.hidden = true;
      });
      play.addEventListener("click", () => {
        play.disabled = true;
        status.textContent = "動画を読み込んでいます…";
        if (video.error) video.load();
        timer = setTimeout(failed, 15000);
        video.play().catch(failed);
      });
      preview.append(video, play);
      card.append(preview, status, fallback);
      if (v.description) card.append(el("p", v.description));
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
