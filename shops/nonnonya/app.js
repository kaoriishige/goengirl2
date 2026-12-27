(async function () {
  "use strict";

  const STORE_ID = "C007";
  const EMOJI_MAP = [
    ["焼き芋", "🍠"],
    ["いちご", "🍓"],
    ["イチゴ", "🍓"],
    ["とちあいか", "🍓"],
    ["しいたけ", "🍄"],
    ["米", "🌾"],
    ["ミルキークイーン", "🌾"],
    ["味噌", "🥣"]
  ];

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pickEmoji(title) {
    const t = String(title || "");
    for (const [kw, em] of EMOJI_MAP) {
      if (t.includes(kw)) return em;
    }
    return "🌿";
  }

  try {
    const res = await fetch(`/.netlify/functions/store-app?store=${encodeURIComponent(STORE_ID)}`, {
      cache: "no-store"
    });
    if (!res.ok) return;
    const data = await res.json();
    const store = data?.store || {};

    // 1. 紹介文・基本情報の同期（公式HP専用設定 hpPage を最優先し、未入力時は共通 storeInfo を使用）
    const hp = store.hpPage && typeof store.hpPage === "object" ? store.hpPage : {};
    if (hp.heroTitle) {
      const titleEl = document.getElementById("hp-hero-title");
      if (titleEl) {
        const lines = String(hp.heroTitle).split(/\r?\n/).filter(Boolean);
        if (lines.length >= 2) {
          titleEl.innerHTML = `${esc(lines[0])}<br><span>${esc(lines.slice(1).join(" "))}</span>`;
        } else {
          titleEl.textContent = hp.heroTitle;
        }
      }
    }
    const leadText = hp.heroLead || store.description;
    if (leadText) {
      const descEl = document.getElementById("hp-description");
      if (descEl) descEl.textContent = leadText;
    }
    if (store.heroImage) {
      const imgEl = document.getElementById("hp-hero-img");
      if (imgEl) imgEl.src = store.heroImage;
    }
    const info = store.storeInfo || {};
    const finalAddress = hp.address || info.address;
    if (finalAddress) {
      const el = document.getElementById("info-address");
      if (el) el.textContent = finalAddress;
      const qAddr = document.getElementById("hp-quick-address");
      if (qAddr) qAddr.textContent = "📍 " + finalAddress;
    }
    const finalAccess = hp.access || info.access;
    if (finalAccess) {
      const qAcc = document.getElementById("hp-quick-access");
      if (qAcc) qAcc.textContent = "🚗 " + finalAccess;
      const iAcc = document.getElementById("info-access");
      if (iAcc) iAcc.textContent = finalAccess;
    }
    const finalHours = hp.hours || info.hours;
    if (finalHours) {
      const row = document.getElementById("info-hours-row");
      const el = document.getElementById("info-hours");
      if (row && el) {
        row.hidden = false;
        el.textContent = finalHours;
      }
    }
    const finalPhone = hp.phone || info.phone;
    if (finalPhone) {
      const row = document.getElementById("info-phone-row");
      const el = document.getElementById("info-phone");
      if (row && el) {
        row.hidden = false;
        el.innerHTML = `<a href="tel:${esc(finalPhone.replace(/[^0-9+]/g, ""))}">${esc(finalPhone)}</a>`;
      }
    }
    const finalClosed = hp.closedDays || info.closedDays;
    if (finalClosed) {
      const el = document.getElementById("info-closed");
      if (el) el.textContent = finalClosed;
    }
    const finalKana = hp.kana || info.kana;
    if (finalKana) {
      const el = document.getElementById("info-kana");
      if (el) el.textContent = finalKana;
    }
    const finalParking = hp.parking || info.parking;
    if (finalParking) {
      const el = document.getElementById("info-parking");
      if (el) el.textContent = finalParking;
    }
    const finalSmoking = hp.smoking || info.smoking;
    if (finalSmoking) {
      const row = document.getElementById("info-smoking-row");
      const el = document.getElementById("info-smoking");
      if (row && el) { row.hidden = false; el.textContent = finalSmoking; }
    }
    const finalCredit = hp.creditCards || info.creditCards;
    if (finalCredit) {
      const row = document.getElementById("info-credit-row");
      const el = document.getElementById("info-credit");
      if (row && el) { row.hidden = false; el.textContent = finalCredit; }
    }
    const finalEmoney = hp.eMoney || info.eMoney;
    if (finalEmoney) {
      const row = document.getElementById("info-emoney-row");
      const el = document.getElementById("info-emoney");
      if (row && el) { row.hidden = false; el.textContent = finalEmoney; }
    }
    const finalKodawari = hp.kodawari || info.kodawari;
    if (finalKodawari) {
      const el = document.getElementById("info-kodawari");
      const tags = String(finalKodawari).split(/[、,／\/\n]+/).map((x) => x.trim()).filter(Boolean);
      if (el && tags.length) {
        el.innerHTML = tags.map((t) => `<span class="kodawari-tag">${esc(t)}</span>`).join("");
      }
    }
    const finalMapUrl = hp.googleMapUrl || store.links?.googleMapUrl || info.mapUrl;
    if (finalMapUrl) {
      const mapBtn = document.getElementById("hp-map-btn");
      if (mapBtn) mapBtn.href = finalMapUrl;
    }

    // 2. 管理ページの「今日のお知らせ（10秒更新）」を同期
    const posts = Array.isArray(store.posts) ? store.posts : [];
    const newsRoot = document.getElementById("hp-news-list");
    if (newsRoot && posts.length > 0) {
      newsRoot.innerHTML = posts.slice(0, 5).map((p) => {
        const dt = p.createdAt ? new Date(p.createdAt).toLocaleDateString("ja-JP") : (p.date || "");
        const imgSrc = p.photoDataUrl || p.imageUrl || "";
        const hasImg = Boolean(imgSrc);
        return `
          <article class="news-card ${hasImg ? "" : "no-img"}">
            ${hasImg ? `<img src="${esc(imgSrc)}" alt="お知らせ写真" loading="lazy">` : ""}
            <div>
              ${dt ? `<div class="news-date">📢 ${esc(dt)} 更新</div>` : ""}
              <p>${esc(p.text || p.body || "")}</p>
            </div>
          </article>
        `;
      }).join("");
    }

    // 3. 管理ページの登録商品（highlights：写真付き対応）を同期
    const highlights = Array.isArray(store.highlights) ? store.highlights : [];
    const prodRoot = document.getElementById("hp-products-grid");
    if (prodRoot && highlights.length > 0) {
      prodRoot.innerHTML = highlights.map((h) => {
        const imgSrc = h.photoDataUrl || h.imageUrl || "";
        return `
        <article class="product-card">
          ${imgSrc ? `<div class="prod-photo-wrap"><img class="prod-photo" src="${esc(imgSrc)}" alt="${esc(h.title || "おすすめ商品")}" loading="lazy"></div>` : ""}
          <div class="prod-top">
            ${imgSrc ? `<span style="font-size:13px;font-weight:800;color:#166534;">🌿 おすすめ</span>` : `<span class="prod-emoji">${pickEmoji(h.title)}</span>`}
            ${h.badge ? `<span class="prod-season">${esc(h.badge)}</span>` : ""}
          </div>
          <h3>${esc(h.title || "")}</h3>
          <p>${esc(h.summary || "")}</p>
          ${h.producer ? `<div class="prod-producer">👨‍🌾 生産者：${esc(h.producer)}</div>` : ""}
        </article>
      `;
      }).join("");
    }

    // 4. リアルタイム割引クーポンを同期
    const coupons = Array.isArray(store.liveCoupons) ? store.liveCoupons : [];
    const couponRoot = document.getElementById("hp-coupons-box");
    if (couponRoot && coupons.length > 0) {
      couponRoot.innerHTML = coupons.map((c) => `
        <div class="live-coupon-card">
          <div>
            <strong>🎫 ${esc(c.productName || "会員限定割引クーポン")}</strong>
            <small>縁musubi会員限定・有効期限 ${esc(c.expiresAt || "")}</small>
          </div>
          <div class="coupon-off">${Number(c.discountYen || 0).toLocaleString("ja-JP")}円引き</div>
        </div>
      `).join("");
    }

    // 5. 納品済みショート動画を同期
    const videos = Array.isArray(store.videos) ? store.videos : [];
    const videoRoot = document.getElementById("hp-videos-grid");
    if (videoRoot && videos.length > 0) {
      videoRoot.innerHTML = videos.map((v) => `
        <div class="video-item">
          <video controls playsinline preload="metadata" src="${esc(v.videoUrl || v.url || "")}"></video>
          <div class="v-title">${esc(v.title || "のんのん屋 紹介動画")}</div>
        </div>
      `).join("");
    }

    // 6. スタンプラリー5個達成時はトップの円枠へご縁スタンプ画像を表示
    try {
      const token = String(localStorage.getItem("goen_line_session_token") || "").trim();
      const circle = document.getElementById("hp-stamp-circle");
      if (token && circle) {
        const hRes = await fetch("/api/goen-map/history", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store"
        });
        if (hRes.ok) {
          const hData = await hRes.json().catch(() => ({}));
          let count = 0;
          const checkins = Array.isArray(hData.checkins) ? hData.checkins : (Array.isArray(hData.history) ? hData.history : []);
          for (const item of checkins) {
            if (String(item?.storeId || item?.shopId || item?.id || "").trim().toUpperCase() === STORE_ID) count += 1;
          }
          if (Array.isArray(hData.stamps)) {
            for (const st of hData.stamps) {
              if (String(st?.storeId || st?.shopId || st?.id || "").trim().toUpperCase() === STORE_ID) {
                const c = Number(st.count ?? st.visitCount ?? st.checkinCount ?? st.stamps);
                if (Number.isFinite(c) && c > count) count = c;
              }
            }
          }
          if (count >= 5) {
            circle.classList.add("is-complete");
            circle.innerHTML = `<img src="/assets/goen-stamp-complete.jpg" alt="ご縁スタンプ5個達成">`;
          } else if (count > 0) {
            circle.innerHTML = `<span class="hp-stamp-hint">${count} / 5</span>`;
          }
        }
      }
    } catch (_) {}
  } catch (_) {}
})();
