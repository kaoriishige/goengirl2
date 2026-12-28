(function () {
  const qs = new URLSearchParams(window.location.search);
  const storeId = String(qs.get("store") || qs.get("id") || "C001").trim();
  const previewTemplate = String(qs.get("template") || "").trim();

  const INDUSTRY_COPY = {
    "神社仏閣": {
      badge: "公式ホームページ",
      aboutTitle: "由緒・境内のご案内",
      highlightsTitle: "境内の見どころ・御朱印・授与品"
    },
    "宿泊施設": {
      badge: "公式ホームページ",
      aboutTitle: "当館のご案内・こだわり",
      highlightsTitle: "客室・お料理・館内施設のご案内"
    },
    "飲食店": {
      badge: "公式ホームページ",
      aboutTitle: "当店のこだわり",
      highlightsTitle: "おすすめメニュー"
    },
    "観光施設": {
      badge: "公式ホームページ",
      aboutTitle: "施設のご案内・楽しみ方",
      highlightsTitle: "見どころ・体験メニュー"
    },
    "農産物直売所": {
      badge: "公式ホームページ",
      aboutTitle: "当直売所のこだわり",
      highlightsTitle: "旬のおすすめ農産物・商品"
    },
    "小売店": {
      badge: "公式ホームページ",
      aboutTitle: "当店のこだわり",
      highlightsTitle: "おすすめ商品・人気アイテム"
    },
    "その他": {
      badge: "公式ホームページ",
      aboutTitle: "ご案内・こだわり",
      highlightsTitle: "おすすめ・サービス案内"
    }
  };

  function schemaTypeForIndustry(ind) {
    const s = String(ind || "");
    if (s.includes("寺") || s.includes("神社")) return "PlaceOfWorship";
    if (s.includes("宿") || s.includes("ホテル") || s.includes("旅館")) return "Hotel";
    if (s.includes("飲食") || s.includes("カフェ") || s.includes("レストラン")) return "Restaurant";
    if (s.includes("観光")) return "TouristAttraction";
    if (s.includes("直売") || s.includes("小売") || s.includes("商店")) return "Store";
    return "LocalBusiness";
  }

  function injectGa4(measurementId) {
    const id = String(measurementId || "").trim().toUpperCase();
    if (!/^G-[A-Z0-9]{6,16}$/.test(id)) return;
    if (document.getElementById("goen-ga4-script")) return;
    const s = document.createElement("script");
    s.id = "goen-ga4-script";
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag("js", new Date());
    gtag("config", id);
  }

  function injectGeoJsonLd(store, hpBuilder, canonicalUrl) {
    const info = store.storeInfo || {};
    const orgSchema = {
      "@context": "https://schema.org",
      "@type": schemaTypeForIndustry(hpBuilder.industry || store.category),
      name: store.name,
      description: hpBuilder.heroSub || store.description || "",
      url: canonicalUrl,
      image: hpBuilder.heroPhotoDataUrl || store.heroImage || undefined,
      telephone: info.phone || undefined,
      address: info.address
        ? {
            "@type": "PostalAddress",
            addressCountry: "JP",
            streetAddress: info.address
          }
        : undefined,
      openingHours: info.hours || undefined
    };

    const faqItems = [];
    if (info.hours) faqItems.push({ q: `${store.name}の営業時間は？`, a: info.hours });
    if (info.closedDays) faqItems.push({ q: `${store.name}の定休日は？`, a: info.closedDays });
    if (info.address || info.access) faqItems.push({ q: `${store.name}の住所・アクセスは？`, a: [info.address, info.access].filter(Boolean).join(" / ") });
    if (info.parking) faqItems.push({ q: `${store.name}に駐車場はありますか？`, a: info.parking });
    if (info.kodawari) faqItems.push({ q: `${store.name}の特徴・こだわりは？`, a: info.kodawari });

    const graph = [orgSchema];
    if (faqItems.length) {
      graph.push({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqItems.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a }
        }))
      });
    }

    const old = document.getElementById("goen-hp-jsonld");
    if (old) old.remove();
    const script = document.createElement("script");
    script.id = "goen-hp-jsonld";
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(graph);
    document.head.appendChild(script);
  }

  function toYoutubeEmbed(url) {
    const s = String(url || "").trim();
    const m = s.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/);
    if (!m) return null;
    return {
      embedUrl: `https://www.youtube-nocookie.com/embed/${m[1]}`,
      isShorts: s.includes("/shorts/")
    };
  }

  function el(tag, text, attrs = {}) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, String(v));
    }
    return node;
  }

  async function init() {
    let data = null;
    try {
      const res = await fetch(`/.netlify/functions/store-app?store=${encodeURIComponent(storeId)}`, { cache: "no-store" });
      if (res.ok) data = await res.json();
    } catch (_) {}

    const store = data?.store || {
      name: storeId,
      category: "提携店舗",
      description: "",
      storeInfo: {},
      links: {},
      highlights: [],
      posts: [],
      videos: [],
      hpBuilder: {}
    };

    const hpBuilder = store.hpBuilder && typeof store.hpBuilder === "object" ? store.hpBuilder : {};
    const templateId = ["standard", "modern", "visual"].includes(previewTemplate)
      ? previewTemplate
      : (["standard", "modern", "visual"].includes(hpBuilder.templateId) ? hpBuilder.templateId : "standard");

    document.body.className = `hp-theme-${templateId}`;

    const industry = hpBuilder.industry || store.category || "その他";
    const copy = INDUSTRY_COPY[industry] || INDUSTRY_COPY["その他"];

    const pageTitle = `${store.name}｜${copy.badge}`;
    document.title = pageTitle;
    const desc = hpBuilder.heroSub || store.description || `${store.name}の公式ホームページです。`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute("content", desc.slice(0, 160));

    const canonicalUrl = hpBuilder.customDomain
      ? `https://${String(hpBuilder.customDomain).replace(/^https?:\/\//i, "").replace(/\/+$/, "")}/`
      : window.location.href;
    let canonLink = document.querySelector('link[rel="canonical"]');
    if (!canonLink) {
      canonLink = document.createElement("link");
      canonLink.rel = "canonical";
      document.head.appendChild(canonLink);
    }
    canonLink.href = canonicalUrl;

    // GA4 自動計測タグ
    if (hpBuilder.ga4MeasurementId) {
      injectGa4(hpBuilder.ga4MeasurementId);
    }
    // AI検索（GEO/SEO）構造化データ
    injectGeoJsonLd(store, hpBuilder, canonicalUrl);

    // ヘッダー・ヒーロー
    const setTxt = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    setTxt("hp-brand-badge", copy.badge);
    setTxt("hp-brand-name", store.name);
    setTxt("hp-industry-tag", industry);

    const addr = store.storeInfo?.address || "";
    const areaTag = document.getElementById("hp-area-tag");
    if (areaTag && addr) {
      areaTag.textContent = `📍 ${addr.slice(0, 26)}`;
      areaTag.hidden = false;
    }

    setTxt("hp-hero-title", hpBuilder.heroCatch || store.hpPage?.heroTitle || store.name);
    setTxt("hp-hero-lead", hpBuilder.heroSub || store.description || "");

    const heroPhoto = hpBuilder.heroPhotoDataUrl || store.heroImage || "";
    const photoEl = document.getElementById("hp-hero-photo");
    const phEl = document.getElementById("hp-hero-photo-placeholder");
    if (photoEl && heroPhoto) {
      photoEl.src = heroPhoto;
      photoEl.alt = `${store.name}の写真`;
      photoEl.hidden = false;
      if (phEl) phEl.hidden = true;
    }

    const charImg = store.characterImage || "";
    const mediaBox = document.querySelector(".hp-hero-media");
    const charWrap = document.getElementById("hp-hero-char-wrap");
    const charEl = document.getElementById("hp-hero-char");
    if (charImg && charWrap && charEl && mediaBox) {
      charEl.src = charImg;
      charEl.alt = `${store.name} 担当ご縁ガール`;
      charWrap.hidden = false;
      mediaBox.classList.add("has-char");
    }

    // ヒーローボタン
    const actionsBox = document.getElementById("hp-hero-actions");
    if (actionsBox) {
      if (store.storeInfo?.phone) {
        const tel = String(store.storeInfo.phone).replace(/[^0-9+]/g, "");
        if (tel) actionsBox.append(el("a", `📞 ${store.storeInfo.phone}`, { href: `tel:${tel}`, class: "hp-btn hp-btn-primary" }));
      }
      if (store.links?.googleMapUrl) {
        actionsBox.append(el("a", "🗺️ Googleマップで見る", { href: store.links.googleMapUrl, target: "_blank", rel: "noopener noreferrer", class: "hp-btn hp-btn-outline" }));
      }
      if (store.links?.snsUrl) {
        actionsBox.append(el("a", "📱 公式SNSを見る", { href: store.links.snsUrl, target: "_blank", rel: "noopener noreferrer", class: "hp-btn hp-btn-outline" }));
      }
    }

    // 自由編集セクション
    const aboutSec = document.getElementById("about");
    const aboutBody = String(hpBuilder.freeSectionBody || store.storeInfo?.kodawari || "").trim();
    if (aboutSec && aboutBody) {
      setTxt("hp-about-title", hpBuilder.freeSectionTitle || copy.aboutTitle);
      setTxt("hp-about-body", aboutBody);
      aboutSec.hidden = false;
    }

    // おすすめ・見どころ
    const hlSec = document.getElementById("highlights");
    const hlGrid = document.getElementById("hp-highlights-grid");
    const highlights = Array.isArray(store.highlights) ? store.highlights : [];
    if (hlSec && hlGrid && highlights.length) {
      setTxt("hp-highlights-title", copy.highlightsTitle);
      for (const h of highlights) {
        const card = el("article", null, { class: "hp-item-card" });
        const imgSrc = h.photoDataUrl || h.imageUrl || "";
        if (imgSrc) card.append(el("img", null, { src: imgSrc, alt: h.title || "" }));
        const body = el("div", null, { class: "hp-item-body" });
        if (h.badge) body.append(el("span", h.badge, { class: "hp-item-badge" }));
        body.append(el("h3", h.title || ""));
        if (h.summary) body.append(el("p", h.summary));
        card.append(body);
        hlGrid.append(card);
      }
      hlSec.hidden = false;
    }

    // 動画（ご縁ガール納品動画 ＋ 店舗本人が追加した動画）
    const vidSec = document.getElementById("videos");
    const vidGrid = document.getElementById("hp-videos-grid");
    const allVideos = [
      ...(Array.isArray(hpBuilder.customVideos) ? hpBuilder.customVideos : []),
      ...(Array.isArray(store.videos) ? store.videos : [])
    ];
    if (vidSec && vidGrid && allVideos.length) {
      for (const v of allVideos) {
        const rawUrl = String(v.url || v.videoUrl || v.videoSrc || "").trim();
        if (!rawUrl) continue;
        const yt = toYoutubeEmbed(rawUrl);
        const card = el("article", null, { class: "hp-video-card" + (yt && !yt.isShorts ? " is-landscape" : "") });
        if (yt) {
          card.append(el("iframe", null, {
            src: yt.embedUrl,
            title: v.title || "紹介動画",
            allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
            allowfullscreen: ""
          }));
        } else {
          const vid = el("video", null, {
            src: rawUrl,
            controls: "",
            playsinline: "",
            preload: "metadata"
          });
          card.append(vid);
        }
        if (v.title) card.append(el("h3", v.title));
        vidGrid.append(card);
      }
      if (vidGrid.children.length) vidSec.hidden = false;
    }

    // 最新のお知らせ
    const newsSec = document.getElementById("news");
    const newsList = document.getElementById("hp-news-list");
    const posts = Array.isArray(store.posts) ? store.posts : [];
    if (newsSec && newsList && posts.length) {
      for (const p of posts.slice(0, 6)) {
        const pImg = p.photoDataUrl || p.imageUrl || "";
        const card = el("article", null, { class: "hp-news-card" + (pImg ? "" : " no-img") });
        if (pImg) card.append(el("img", null, { src: pImg, alt: "お知らせ写真" }));
        const body = el("div");
        const dt = p.createdAt ? new Date(p.createdAt).toLocaleDateString("ja-JP") : (p.date || "");
        if (dt) body.append(el("div", `📅 ${dt}`, { class: "hp-news-date" }));
        body.append(el("p", p.text || p.body || "", { class: "hp-pre" }));
        card.append(body);
        newsList.append(card);
      }
      newsSec.hidden = false;
    }

    // 縁musubiリンク
    const mapLink = document.getElementById("hp-goen-map-link");
    if (mapLink) mapLink.href = `/goen-map/store.html?id=${encodeURIComponent(storeId)}`;

    // 基本情報テーブル
    const tbody = document.getElementById("hp-info-tbody");
    const info = store.storeInfo || {};
    const addRow = (label, val) => {
      if (!val || !tbody) return;
      const tr = el("tr");
      tr.append(el("th", label));
      const td = el("td");
      if (typeof val === "string") td.textContent = val;
      else td.append(val);
      tr.append(td);
      tbody.append(tr);
    };
    addRow("名称", store.name);
    if (info.kana) addRow("フリガナ", info.kana);
    addRow("業種・ジャンル", industry);
    if (info.address) addRow("住所", info.address);
    if (info.access) addRow("アクセス", info.access);
    if (info.phone) {
      const tel = String(info.phone).replace(/[^0-9+]/g, "");
      addRow("電話番号", tel ? el("a", info.phone, { href: `tel:${tel}`, style: "font-weight:800;text-decoration:none;" }) : info.phone);
    }
    if (info.hours) addRow("営業時間", info.hours);
    if (info.closedDays) addRow("定休日", info.closedDays);
    if (info.parking) addRow("駐車場", info.parking);
    if (info.smoking) addRow("禁煙・喫煙", info.smoking);
    if (info.creditCards) addRow("クレジットカード", info.creditCards);
    if (info.eMoney) addRow("電子マネー・その他", info.eMoney);
    if (info.kodawari) addRow("こだわり", el("div", info.kodawari, { class: "hp-pre" }));

    const mapActions = document.getElementById("hp-map-actions");
    if (mapActions && store.links?.googleMapUrl) {
      mapActions.append(el("a", "🗺️ Googleマップで経路を見る ↗", {
        href: store.links.googleMapUrl,
        target: "_blank",
        rel: "noopener noreferrer",
        class: "hp-btn hp-btn-primary"
      }));
    }

    setTxt("hp-footer-name", store.name);
    setTxt("hp-footer-address", info.address || "");
  }

  init();
})();
