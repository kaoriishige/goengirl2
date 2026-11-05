import { el, image } from "./client.mjs";
const cards = [
    ["狩野みるく", "/assets/touch/milk-moo.webp"],
    ["那須乃つつじ", "/assets/touch/tsutsuji.webp"],
    ["大俵ちか", "/assets/touch/chika.webp"],
  ],
  dialog = document.querySelector("#card-dialog");
let trigger;
for (const [name, src] of cards) {
  const button = el("button");
  button.append(el("strong", name), image(src, name + "の公式画像"));
  button.onclick = () => {
    trigger = button;
    document.querySelector("#card-title").textContent = name;
    document.querySelector("#card-image").src = src;
    document.querySelector("#card-image").alt = name;
    if (typeof dialog.showModal !== "function") {
      location.href = src;
      return;
    }
    dialog.showModal();
    document.querySelector("#close-card").focus();
  };
  document.querySelector("#cards").append(button);
}
document.querySelector("#close-card").onclick = () => dialog.close();
dialog.addEventListener("close", () => trigger?.focus());
