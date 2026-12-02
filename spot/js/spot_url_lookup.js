(function () {
  const URL_FIELDS = [
    "reg-google-maps-url",
    "reg-instagram-url",
    "reg-official-url",
    "reg-x-url",
    "reg-tiktok-url",
    "reg-youtube-url",
  ];

  function resolveOpenableUrl(val) {
    let s = String(val || "").trim();
    if (!s) return "";
    if (!/^https?:\/\//i.test(s) && /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(s)) {
      s = "https://" + s;
    }
    if (!/^https?:\/\//i.test(s)) return "";
    try {
      const u = new URL(s);
      return u.protocol === "http:" || u.protocol === "https:" ? u.href : "";
    } catch (_) {
      return "";
    }
  }

  function styleConfirmLink(link, active, isPink) {
    const base =
      "display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;padding:9px 12px;border-radius:6px;font-size:12px;font-weight:800;text-decoration:none;flex-shrink:0;transition:opacity 0.15s;";
    if (active) {
      link.style.cssText =
        base +
        (isPink
          ? "background:#fce7f3;color:#be185d;border:1.5px solid #f472b6;cursor:pointer;opacity:1;pointer-events:auto;"
          : "background:#e0f2fe;color:#0369a1;border:1.5px solid #38bdf8;cursor:pointer;opacity:1;pointer-events:auto;");
      link.removeAttribute("aria-disabled");
      link.title = "新しいタブで開いて確認";
    } else {
      link.style.cssText =
        base +
        "background:#f1f5f9;color:#94a3b8;border:1px solid #cbd5e1;cursor:default;opacity:0.65;pointer-events:none;";
      link.setAttribute("aria-disabled", "true");
      link.title = "URLを入力すると確認できます";
    }
  }

  function attachOpenConfirmLinks() {
    for (const id of URL_FIELDS) {
      const input = document.getElementById(id);
      if (!input || input.dataset.confirmLinkAttached) continue;
      input.dataset.confirmLinkAttached = "true";

      const wrap = document.createElement("div");
      wrap.style.cssText = "display:flex;gap:8px;align-items:center;";
      input.parentNode.insertBefore(wrap, input);
      input.style.flex = "1";
      input.style.minWidth = "0";
      wrap.appendChild(input);

      const link = document.createElement("a");
      link.textContent = "🔗 確認";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      wrap.appendChild(link);

      const sync = () => {
        const href = resolveOpenableUrl(input.value);
        if (href) {
          link.href = href;
          styleConfirmLink(link, true, false);
        } else {
          link.removeAttribute("href");
          styleConfirmLink(link, false, false);
        }
      };
      input.addEventListener("input", sync);
      input.addEventListener("change", sync);
      input.addEventListener("blur", sync);
      sync();
      input._syncConfirmLink = sync;
    }
  }

  function extractInstagramHandle(rawValue, fallbackUrl) {
    let v = String(rawValue || "").trim();
    if (!v && fallbackUrl) v = String(fallbackUrl).trim();
    if (!v) return "";
    const urlMatch = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
    if (
      urlMatch &&
      urlMatch[1] &&
      !/^(p|reel|reels|tv|stories|explore|accounts|share|tags|developer|about|legal)$/i.test(urlMatch[1])
    ) {
      return "@" + urlMatch[1];
    }
    v = v.replace(/^@+/, "").replace(/\/+$/, "").trim();
    if (/^[A-Za-z0-9._]+$/.test(v)) return "@" + v;
    return "";
  }

  function attachInstagramCollabConfirmLink() {
    const input = document.getElementById("reg-instagram-collab-account");
    if (!input || input.dataset.confirmLinkAttached) return;
    input.dataset.confirmLinkAttached = "true";

    const wrap = document.createElement("div");
    wrap.style.cssText = "display:flex;gap:8px;align-items:center;";
    input.parentNode.insertBefore(wrap, input);
    input.style.flex = "1";
    input.style.minWidth = "0";
    wrap.appendChild(input);

    const link = document.createElement("a");
    link.textContent = "🔗 確認";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    wrap.appendChild(link);

    const sync = () => {
      const handle = extractInstagramHandle(input.value, "");
      if (handle) {
        link.href = `https://www.instagram.com/${handle.replace(/^@/, "")}/`;
        styleConfirmLink(link, true, true);
      } else {
        link.removeAttribute("href");
        styleConfirmLink(link, false, true);
      }
    };
    input.addEventListener("input", sync);
    input.addEventListener("change", sync);
    input.addEventListener("blur", sync);
    sync();
    input._syncConfirmLink = sync;
  }

  function applyUrlValue(id, value) {
    const input = document.getElementById(id);
    if (!input || !value) return false;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (typeof input._syncConfirmLink === "function") input._syncConfirmLink();
    return true;
  }

  function syncAllConfirmLinks() {
    for (const id of [...URL_FIELDS, "reg-instagram-collab-account"]) {
      const el = document.getElementById(id);
      if (el && typeof el._syncConfirmLink === "function") el._syncConfirmLink();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    attachOpenConfirmLinks();
    attachInstagramCollabConfirmLink();
    setTimeout(syncAllConfirmLinks, 400);
    setTimeout(syncAllConfirmLinks, 1500);
    window.addEventListener("load", syncAllConfirmLinks);

    const btn = document.getElementById("btn-spot-ai-lookup");
    const status = document.getElementById("spot-ai-lookup-status");
    if (!btn) return;

    btn.addEventListener("click", async () => {
      const name = document.getElementById("reg-name")?.value.trim() || "";
      const address = document.getElementById("reg-address")?.value.trim() || "";
      if (name.length < 2) {
        if (status) status.textContent = "⚠️ 先に上の「施設・店舗名」（と所在地）をご入力ください。";
        document.getElementById("reg-name")?.focus();
        return;
      }

      btn.disabled = true;
      const origText = btn.textContent;
      btn.textContent = "🔍 調査中…（10秒ほどかかります）";
      if (status) status.textContent = "AIが公式HP・Googleマップ・SNS・Instagram共同投稿アカウントを調査しています…";

      try {
        const res = await fetch("/.netlify/functions/spot-url-lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, address }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "URLを自動取得できませんでした。");
        }
        const u = data.urls || {};
        let count = 0;
        if (applyUrlValue("reg-google-maps-url", u.googleMapsUrl)) count++;
        if (applyUrlValue("reg-official-url", u.officialUrl)) count++;
        if (applyUrlValue("reg-instagram-url", u.instagramUrl)) count++;
        const collabHandle = extractInstagramHandle(u.instagramCollabAccount, u.instagramUrl);
        if (collabHandle && applyUrlValue("reg-instagram-collab-account", collabHandle)) count++;
        if (applyUrlValue("reg-x-url", u.xUrl)) count++;
        if (applyUrlValue("reg-tiktok-url", u.tiktokUrl)) count++;
        if (applyUrlValue("reg-youtube-url", u.youtubeUrl)) count++;

        if (status) {
          status.textContent =
            count > 0
              ? `✅ ${count}件のURL・アカウントが見つかりました。各欄の「🔗 開いて確認」をタップして正しい店舗かご確認ください。`
              : "ℹ️ 一致するURLが見つかりませんでした。お持ちのURLがあれば手入力してください。";
        }
      } catch (err) {
        if (status) status.textContent = "⚠️ " + (err.message || "調査に失敗しました。");
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });
})();
