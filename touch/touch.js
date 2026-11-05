(() => {
  "use strict";
  const gallery = document.getElementById("card-gallery");
  const dialog = document.getElementById("card-preview");
  const content = document.getElementById("preview-content");
  const heading = document.getElementById("preview-title");
  let trigger = null;
  for (const [id, direction] of [
    ["cards-prev", -1],
    ["cards-next", 1],
  ]) {
    document.getElementById(id).addEventListener("click", () => {
      const card = gallery.querySelector(".card-slot");
      const distance =
        card.getBoundingClientRect().width +
        parseFloat(getComputedStyle(gallery).gap);
      gallery.scrollBy({
        left: distance * direction,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
  }
  gallery.addEventListener("click", (event) => {
    const card = event.target.closest("[data-card-preview]");
    if (!card || typeof dialog.showModal !== "function") return;
    event.preventDefault();
    trigger = card;
    const preview = document.createElement("article");
    preview.className = card.className;
    for (const child of card.childNodes) preview.append(child.cloneNode(true));
    for (const image of preview.querySelectorAll("img")) {
      image.loading = "eager";
      image.removeAttribute("srcset");
      image.removeAttribute("sizes");
      image.src = card.href;
    }
    content.replaceChildren(preview);
    heading.textContent =
      card.querySelector(".card-name").textContent + "のカード";
    dialog.showModal();
    document.body.classList.add("preview-open");
    document.getElementById("preview-close").focus();
  });
  document
    .getElementById("preview-close")
    .addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    document.body.classList.remove("preview-open");
    content.replaceChildren();
    if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
  });
})();

// The catalog controls presentation only, never authentication or paid permissions.
(() => {
  const allowed = new Set(["提供中", "開発中", "今後公開予定"]);
  for (const item of window.GoenContentCatalog || []) {
    if (!allowed.has(item.status)) continue;
    const tile = document.querySelector('[data-content-id="' + item.id + '"]');
    if (tile) {
      tile.dataset.status = item.status;
      tile.querySelector(".content-state").textContent = item.status;
      tile.querySelector("h3").textContent = item.name;
      if (
        item.href.startsWith("#") &&
        document.getElementById(item.href.slice(1))
      )
        tile.href = item.href;
      tile.setAttribute(
        "aria-label",
        item.name + "・" + item.status + "・紹介を見る",
      );
    }
    const detail = document.querySelector(
      '[data-content-detail="' + item.id + '"] .content-state',
    );
    if (detail) detail.textContent = item.status;
  }
})();
