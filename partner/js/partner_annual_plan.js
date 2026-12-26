/**
 * ご縁ガール 提携店舗管理ポータル：年間48本動画企画マネージャー
 * (partner/js/partner_annual_plan.js)
 *
 * - 既存の動画依頼・確認・納品管理・年間48本納品カウントとは完全に分離して動作
 * - 認証済み店舗トークン（X-Partner-Token）で自店舗の年間48本企画のみを取得・生成・確認・修正希望管理
 */
(function () {
  "use strict";

  const API_ENDPOINT = "/.netlify/functions/partner-annual-plans";
  const INDUSTRIES = [
    "飲食店",
    "小売店",
    "宿泊施設",
    "観光施設",
    "農産物直売所",
    "神社仏閣",
    "その他"
  ];

  function resolveInitialTargetMonth() {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTok = String(params.get("token") || "").trim().toLowerCase();
      const shopInfo = window.partnerStore?.getCurrentShop?.()?.info || null;
      const shopId = String(shopInfo?.id || window.partnerStore?.currentShopId || "").toUpperCase();
      if (typeof window.getPartnerTargetVideoMonth === "function") {
        const tm = window.getPartnerTargetVideoMonth(shopId || (urlTok.includes("c007") ? "C007" : ""), shopInfo);
        return tm.month;
      }
      if (shopId === "C007" || urlTok.includes("c007")) return 12;
    } catch (_) {}
    return new Date().getMonth() + 1;
  }

  const initialMonth = resolveInitialTargetMonth();
  const state = {
    year: new Date().getFullYear(),
    startMonth: initialMonth,
    userChangedStartMonth: false,
    viewMode: "month", // "month" | "all"
    selectedMonth: initialMonth,
    statusFilter: "all", // "all" | "unreviewed" | "approved" | "revision_requested"
    loading: false,
    generating: false,
    generatingProgress: "",
    lookingUpUrls: false,
    lookupMessage: "",
    lookupError: "",
    urlChecks: null,
    snsStrategy: null,
    manualDetailsOpen: false,
    profile: null,
    planDoc: null,
    profileFormOpen: true,
    activeDetailPlanNo: null,
    selectedRequestMonth: initialMonth,
    selectedRequestPlanNo: null,
    becauseGenerating: false,
    becauseSaving: false,
    becauseMessage: "",
    becauseError: "",
    becauseEditingIdx: null,
    becauseExpanded: true,
    retailUrlsOpen: true,
    error: ""
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getPartnerToken() {
    try {
      const urlTok = new URLSearchParams(window.location.search).get("token");
      if (urlTok && String(urlTok).trim()) return String(urlTok).trim();

      const sessRaw = sessionStorage.getItem("goen_girl_partner_session");
      if (sessRaw) {
        try {
          const sess = JSON.parse(sessRaw);
          if (sess?.token && String(sess.token).trim()) return String(sess.token).trim();
        } catch (_) {}
      }

      const shop = typeof partnerStore !== "undefined" ? partnerStore.getCurrentShop() : null;
      if (shop?.info?.token && String(shop.info.token).trim()) {
        return String(shop.info.token).trim();
      }

      return String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
    } catch (_) {
      return "";
    }
  }

  function buildDefaultProfileFromExistingShop() {
    const shop = typeof partnerStore !== "undefined" ? partnerStore.getCurrentShop() : null;
    const info = shop?.info || {};
    const existingIndustry = String(info.industry || "").trim();
    let planIndustry = "その他";
    if (INDUSTRIES.includes(existingIndustry)) {
      planIndustry = existingIndustry;
    } else if (/飲食|レストラン|カフェ|蕎麦|そば|ラーメン|居酒屋|寿司|パン|スイーツ/.test(existingIndustry)) {
      planIndustry = "飲食店";
    } else if (/ホテル|旅館|宿|ペンション|民宿/.test(existingIndustry)) {
      planIndustry = "宿泊施設";
    } else if (/観光|牧場|美術館|博物館|レジャー|公園|体験/.test(existingIndustry)) {
      planIndustry = "観光施設";
    } else if (/直売|農産|道の駅/.test(existingIndustry)) {
      planIndustry = "農産物直売所";
    } else if (/神社|寺|仏閣/.test(existingIndustry)) {
      planIndustry = "神社仏閣";
    } else if (/小売|ショップ|雑貨|土産|物産|販売/.test(existingIndustry)) {
      planIndustry = "小売店";
    }

    const registeredPhotos = [];
    if (Array.isArray(shop?.requests)) {
      for (const r of shop.requests) {
        if (Array.isArray(r?.images)) {
          for (const img of r.images) {
            if (img?.fileName || img?.comment) {
              registeredPhotos.push(`${img.fileName || "登録写真"}（${img.comment || "店舗素材"}）`);
            }
          }
        }
      }
    }

    return {
      store_name: info.name || "",
      plan_industry: planIndustry,
      plan_industry_other: planIndustry === "その他" ? existingIndustry : "",
      official_url: info.officialUrl || info.website || "",
      google_maps_url: info.googleMapsUrl || info.mapUrl || "",
      sns_url: info.snsUrl || info.instagramUrl || "",
      address: info.address || "",
      features: info.description || "",
      main_products: "",
      price_range: "",
      target_customers: "",
      seasonal_events: "",
      registered_photos: registeredPhotos.slice(0, 10)
    };
  }

  async function apiFetch(method, query = "", payload = null) {
    const token = getPartnerToken();
    const shopId = (typeof partnerStore !== "undefined" ? partnerStore.currentShopId : "") || "";
    const isAdminMode = Boolean(
      typeof isPartnerAdminMode !== "undefined"
        ? isPartnerAdminMode
        : sessionStorage.getItem("goen_partner_admin_mode") === "true"
    );
    if (!token && !isAdminMode) {
      throw new Error("店舗認証トークンが確認できません。専用ログインURLから開き直してください。");
    }
    const headers = {};
    if (token) headers["X-Partner-Token"] = token;
    if (shopId) headers["X-Admin-Shop-Id"] = shopId;
    try {
      const user = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.().currentUser;
      if (user) {
        const idToken = await user.getIdToken().catch(() => "");
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
      }
    } catch (_) {}
    const options = { method, headers, cache: "no-store", credentials: "same-origin" };
    if (payload !== null) {
      headers["Content-Type"] = "application/json";
      options.body = JSON.stringify({ ...payload, token });
    }
    const res = await fetch(`${API_ENDPOINT}${query}`, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `サーバーエラー (HTTP ${res.status})`);
      err.status = res.status;
      err.code = data.code || "";
      err.data = data;
      throw err;
    }
    return data;
  }

  function statusMeta(status) {
    if (status === "approved") {
      return { label: "確認済み", bg: "#dcfce7", color: "#166534", border: "#86efac", icon: "✔" };
    }
    if (status === "revision_requested") {
      return { label: "修正希望", bg: "#fef3c7", color: "#92400e", border: "#fcd34d", icon: "✏️" };
    }
    return { label: "未確認", bg: "#f1f5f9", color: "#475569", border: "#cbd5e1", icon: "○" };
  }

  function computeStats(plans) {
    const list = Array.isArray(plans) ? plans : [];
    const total = list.length;
    const approved = list.filter((p) => p.review_status === "approved").length;
    const revision = list.filter((p) => p.review_status === "revision_requested").length;
    const unreviewed = Math.max(0, total - approved - revision);
    const byMonth = {};
    for (let m = 1; m <= 12; m++) {
      const mList = list.filter((p) => Number(p.month) === m);
      byMonth[m] = {
        total: mList.length,
        approved: mList.filter((p) => p.review_status === "approved").length,
        revision: mList.filter((p) => p.review_status === "revision_requested").length,
        unreviewed: mList.filter((p) => p.review_status !== "approved" && p.review_status !== "revision_requested").length
      };
    }
    return { total, approved, revision, unreviewed, byMonth };
  }

  function buildQuarterGroups(startMonth) {
    const base = Number.isInteger(Number(startMonth)) && Number(startMonth) >= 1 && Number(startMonth) <= 12
      ? Number(startMonth)
      : 1;
    const monthSeasonShort = {
      1: "新春・冬", 2: "真冬", 3: "早春", 4: "春・桜", 5: "新緑・GW", 6: "初夏・梅雨",
      7: "盛夏", 8: "真夏・お盆", 9: "初秋", 10: "秋本番", 11: "晩秋", 12: "冬・年末"
    };
    return [0, 1, 2, 3].map((idx) => {
      const months = [0, 1, 2].map((offset) => ((base - 1 + idx * 3 + offset) % 12) + 1);
      const labelMonths = months.map((m) => `${m}月`).join("・");
      return {
        q: idx + 1,
        title: `第${idx + 1}回（${labelMonths}）`,
        months,
        season: `${monthSeasonShort[months[0]] || ""}〜${monthSeasonShort[months[2]] || ""}`
      };
    });
  }

  function buildOrderedMonthsFromStart(startMonth) {
    const base = Number.isInteger(Number(startMonth)) && Number(startMonth) >= 1 && Number(startMonth) <= 12
      ? Number(startMonth)
      : 1;
    return Array.from({ length: 12 }, (_, idx) => ((base - 1 + idx) % 12) + 1);
  }

  async function loadAnnualPlan() {
    if (!state.monthInitialized) {
      const shopInfo = window.partnerStore?.getCurrentShop?.()?.info || null;
      const shopId = shopInfo?.id || window.partnerStore?.currentShopId || "";
      if (typeof window.getPartnerTargetVideoMonth === "function") {
        const tm = window.getPartnerTargetVideoMonth(shopId, shopInfo);
        state.year = tm.year;
        state.selectedMonth = tm.month;
        state.selectedRequestMonth = tm.month;
      }
      state.monthInitialized = true;
    }
    state.loading = true;
    state.error = "";
    renderUI();
    try {
      const data = await apiFetch("GET", `?year=${encodeURIComponent(state.year)}`);
      if (data?.shopId && !state.userChangedMonth) {
        const tm = typeof window.getPartnerTargetVideoMonth === "function"
          ? window.getPartnerTargetVideoMonth(data.shopId, window.partnerStore?.getCurrentShop?.()?.info || null)
          : { month: String(data.shopId).toUpperCase() === "C007" ? 12 : state.selectedMonth };
        state.selectedMonth = tm.month;
        state.selectedRequestMonth = tm.month;
      }
      state.planDoc = data.plan || null;
      state.snsStrategy = data.snsStrategy || data.plan?.sns_strategy || null;
      state.profile = data.profile || data.plan?.profile_snapshot || buildDefaultProfileFromExistingShop();
      if (state.profile?.because_matrix?.confirmed === true) {
        state.becauseExpanded = false;
      }
      if (!state.userChangedStartMonth) {
        const savedStart = Number(state.profile?.start_month);
        if (Number.isInteger(savedStart) && savedStart >= 1 && savedStart <= 12) {
          state.startMonth = savedStart;
        } else if (state.selectedMonth >= 1 && state.selectedMonth <= 12) {
          state.startMonth = state.selectedMonth;
        }
      }
      state.profileFormOpen = true;
    } catch (err) {
      state.error = err.message || "年間企画の読み込みに失敗しました。";
      if (!state.profile) state.profile = buildDefaultProfileFromExistingShop();
    } finally {
      state.loading = false;
      renderUI();
    }
  }

  function normalizeHttpUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (!/^https?:\/\//i.test(s)) return "";
    try {
      const u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") ? u.href : "";
    } catch (_) {
      return "";
    }
  }

  function getProfileSnsUrls(profile) {
    const out = [];
    if (Array.isArray(profile?.sns_urls)) {
      for (const u of profile.sns_urls) {
        const s = String(u || "").trim();
        if (s && !out.includes(s)) out.push(s);
      }
    }
    if (typeof profile?.sns_url === "string" && profile.sns_url.trim()) {
      for (const line of profile.sns_url.split(/\r?\n/)) {
        const s = line.trim();
        if (s && !out.includes(s)) out.push(s);
      }
    }
    return out;
  }

  function readSnsUrlsFromForm(currentProfile) {
    const inputs = Array.from(document.querySelectorAll(".ap-sns-url-input"));
    if (inputs.length > 0) {
      return inputs.map((el) => el.value.trim()).filter(Boolean);
    }
    return getProfileSnsUrls(currentProfile);
  }

  function extractInstagramAccountFromUrls(snsUrls = []) {
    const reserved = new Set(["p", "reel", "reels", "stories", "explore", "share", "accounts", "about", "developer", "legal", "direct"]);
    for (const raw of snsUrls || []) {
      const text = String(raw || "").trim();
      if (!text) continue;
      // テキスト混じりペーストや https:// なしURLからも instagram.com/<username> を抽出
      const reMatch = text.match(/(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\/@?([a-zA-Z0-9._]{1,40})(?:[/?#]|$)/i);
      if (reMatch && reMatch[1] && !reserved.has(reMatch[1].toLowerCase())) {
        return `@${reMatch[1]}`;
      }
      try {
        const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
        if (!u.hostname.toLowerCase().includes("instagram.com")) continue;
        const first = u.pathname.split("/").filter(Boolean)[0] || "";
        const clean = first.replace(/^@+/, "");
        if (clean && !reserved.has(clean.toLowerCase())) {
          return `@${clean}`;
        }
      } catch (_) {}
    }
    return "";
  }

  function normalizeInstagramCollabAccount(raw) {
    const s = String(raw || "").trim().replace(/\s+/g, "");
    if (!s) return "";
    if (/^https?:\/\/(www\.)?instagram\.com\//i.test(s)) {
      return extractInstagramAccountFromUrls([s]);
    }
    const clean = s.replace(/^@+/, "");
    return clean ? `@${clean}` : "";
  }

  function readProfileForm() {
    const currentProfile = state.profile || buildDefaultProfileFromExistingShop();
    const photosEl = document.getElementById("ap-registered-photos");
    const photosText = photosEl ? photosEl.value : (currentProfile.registered_photos || []).join("\n");
    const snsUrls = readSnsUrlsFromForm(currentProfile);
    const collabEl = document.getElementById("ap-instagram-collab-account");
    const rawCollab = collabEl ? collabEl.value : (currentProfile.instagram_collab_account || "");
    const normalizedCollab = normalizeInstagramCollabAccount(rawCollab);
    const retailPatch = (window.GoenRetailAnnualPlan && window.GoenRetailAnnualPlan.isRetailProfile(currentProfile))
      ? window.GoenRetailAnnualPlan.readRetailFieldsFromDom(currentProfile)
      : {
          retail_products: Array.isArray(currentProfile.retail_products) ? currentProfile.retail_products : [],
          retail_angles: Array.isArray(currentProfile.retail_angles) ? currentProfile.retail_angles : []
        };
    return {
      store_name: document.getElementById("ap-store-name")?.value.trim() ?? (currentProfile.store_name || ""),
      plan_industry: currentProfile.plan_industry || "その他",
      plan_industry_other: currentProfile.plan_industry_other || "",
      start_month: state.startMonth,
      retail_products: retailPatch.retail_products,
      retail_angles: retailPatch.retail_angles,
      official_url: document.getElementById("ap-official-url")?.value.trim() ?? (currentProfile.official_url || ""),
      google_maps_url: document.getElementById("ap-google-maps-url")?.value.trim() ?? (currentProfile.google_maps_url || ""),
      sns_url: snsUrls[0] || "",
      sns_urls: snsUrls,
      instagram_collab_account: normalizedCollab,
      address: document.getElementById("ap-address")?.value.trim() ?? (currentProfile.address || ""),
      features: document.getElementById("ap-features")?.value.trim() ?? (currentProfile.features || ""),
      main_products: document.getElementById("ap-main-products")?.value.trim() ?? (currentProfile.main_products || ""),
      price_range: document.getElementById("ap-price-range")?.value.trim() ?? (currentProfile.price_range || ""),
      target_customers: document.getElementById("ap-target-customers")?.value.trim() ?? (currentProfile.target_customers || ""),
      seasonal_events: document.getElementById("ap-seasonal-events")?.value.trim() ?? (currentProfile.seasonal_events || ""),
      registered_photos: photosText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      custom_sns_strategy: currentProfile.custom_sns_strategy || null,
      because_matrix: currentProfile.because_matrix || null
    };
  }

  function validateRequiredProfileForPlan(profile) {
    const missing = [];
    if (!profile.store_name) missing.push({ id: "ap-store-name", label: "店舗名" });
    if (!profile.address) missing.push({ id: "ap-address", label: "所在地" });
    if (!profile.features) missing.push({ id: "ap-features", label: "店舗の特徴・強み" });
    if (!profile.main_products) missing.push({ id: "ap-main-products", label: "主力商品・サービス" });
    return missing;
  }

  function validateUrlInputs(profile) {
    const bad = [];
    const pairs = [
      ["official_url", "ap-official-url", "公式ホームページURL"],
      ["google_maps_url", "ap-google-maps-url", "GoogleマップURL"]
    ];
    for (const [key, id, label] of pairs) {
      const val = String(profile[key] || "").trim();
      if (val && !normalizeHttpUrl(val)) {
        bad.push({ id, label });
      }
    }
    const snsInputs = Array.from(document.querySelectorAll(".ap-sns-url-input"));
    if (snsInputs.length > 0) {
      snsInputs.forEach((el, idx) => {
        const val = el.value.trim();
        if (val && !normalizeHttpUrl(val)) {
          bad.push({ id: el.id || `ap-sns-url-${idx}`, label: `公式SNS URL (${idx + 1}件目)` });
        }
      });
    } else {
      const list = getProfileSnsUrls(profile);
      list.forEach((val, idx) => {
        if (val && !normalizeHttpUrl(val)) {
          bad.push({ id: `ap-sns-url-${idx}`, label: `公式SNS URL (${idx + 1}件目)` });
        }
      });
    }
    return bad;
  }

  function openConfirmUrl(inputId, label) {
    const val = document.getElementById(inputId)?.value.trim() || "";
    const safe = normalizeHttpUrl(val);
    if (!safe) {
      alert(`${label}に「https://」から始まる正しいURLを入力してから確認ボタンを押してください。`);
      document.getElementById(inputId)?.focus();
      return;
    }
    window.open(safe, "_blank", "noopener,noreferrer");
  }

  function isUnconfirmedNoteText(text) {
    const s = String(text || "").trim();
    if (!s) return false;
    if (/^(未確認|不明|情報なし|確認できず|特定できず)$/i.test(s)) return true;
    const hits = (s.match(/未確認|読み取れず|読み取れません|確認できていません|確認できず|特定できず|特定できません/g) || []).length;
    return hits >= 2 || (hits >= 1 && s.length < 100);
  }

  function cleanUnconfirmedProfileFields(profile) {
    if (!profile) return profile;
    const cleaned = { ...profile };
    if (isUnconfirmedNoteText(cleaned.features)) cleaned.features = "";
    if (isUnconfirmedNoteText(cleaned.main_products)) cleaned.main_products = "";
    return cleaned;
  }

  async function handleLookupUrls() {
    if (state.lookingUpUrls) return;
    const profile = cleanUnconfirmedProfileFields(readProfileForm());
    const badUrls = validateUrlInputs(profile);
    if (badUrls.length > 0) {
      alert(`URL形式が正しくない項目があります（https:// から入力してください）：\n・${badUrls.map((b) => b.label).join("\n・")}`);
      document.getElementById(badUrls[0].id)?.focus();
      return;
    }
    if (!profile.store_name && !profile.official_url && !profile.google_maps_url && !profile.sns_url) {
      alert("自動取得するには、公式ホームページURL・GoogleマップURL・SNS URLのいずれか（または店舗名）を入力してください。");
      document.getElementById("ap-official-url")?.focus();
      return;
    }

    const hasExistingManualText = Boolean(
      profile.features || profile.main_products || profile.price_range || profile.target_customers || profile.seasonal_events
    );
    let overwriteExisting = true;
    if (hasExistingManualText) {
      overwriteExisting = confirm(
        "すでに入力済みの店舗情報があります。\n\n[OK] 取得した最新情報で上書きする\n[キャンセル] 空欄の項目だけを自動補完する"
      );
    }

    state.lookingUpUrls = true;
    state.lookupMessage = "";
    state.lookupError = "";
    state.profile = profile;
    renderUI();

    try {
      const researchData = await apiFetch("POST", "", {
        action: "lookup_urls",
        stage: "research",
        year: state.year,
        profile
      });
      const data = await apiFetch("POST", "", {
        action: "lookup_urls",
        stage: "synthesize",
        year: state.year,
        profile,
        research: {
          fetched_text: researchData.fetched_text || "",
          web_research_notes: researchData.web_research_notes || "",
          url_checks: researchData.url_checks || null
        }
      });
      const ext = data.extracted || {};
      const pick = (key) => {
        const cur = String(profile[key] || "").trim();
        const next = String(ext[key] || "").trim();
        if (!next) return cur;
        if (!cur) return next;
        return overwriteExisting ? next : cur;
      };
      const merged = {
        ...profile,
        official_url: profile.official_url || ext.official_url || "",
        google_maps_url: profile.google_maps_url || ext.google_maps_url || "",
        sns_url: profile.sns_url || ext.sns_url || "",
        sns_urls: (Array.isArray(profile.sns_urls) && profile.sns_urls.length > 0)
          ? profile.sns_urls
          : (ext.sns_url ? [ext.sns_url] : []),
        address: pick("address"),
        features: pick("features"),
        main_products: pick("main_products"),
        price_range: pick("price_range"),
        target_customers: pick("target_customers"),
        seasonal_events: pick("seasonal_events"),
        custom_sns_strategy: ext.custom_sns_strategy || profile.custom_sns_strategy || null
      };
      state.profile = merged;
      if (data.snsStrategy) state.snsStrategy = data.snsStrategy;
      state.urlChecks = data.url_checks || null;
      if (data.insufficient_info) {
        state.profileFormOpen = true;
        state.manualDetailsOpen = true;
        state.lookupMessage = "";
        state.lookupError =
          `InstagramなどのSNSはログイン制限により自動読取できませんでした。下の「コンセプト・特徴」または「主力商品・メニュー」に、Instagramのプロフィール文や扱っている商品を2〜3行コピペするか、公式HP／GoogleマップURLを追加してから実行してください。${data.missing_reason ? `（${data.missing_reason}）` : ""}`;
      } else {
        state.lookupMessage =
          `✅ URLから店舗情報を自動取得しました。${data.summary_note ? `（${data.summary_note}）` : ""} 各URLの「確認」ボタンと下の入力内容をご確認・必要に応じて追記してください。`;
      }

      // 自動取得した情報をプロフィールへ保存しておく
      try {
        const saved = await apiFetch("POST", "", { action: "save_profile", year: state.year, profile: merged });
        if (saved?.profile) {
          state.profile = saved.profile;
          syncProfileUrlsToNetworkListing(state.profile);
        }
      } catch (_) {}
    } catch (err) {
      state.lookupError = err.message || "URLからの自動取得に失敗しました。手入力でもそのまま企画生成できます。";
    } finally {
      state.lookingUpUrls = false;
      renderUI();
    }
  }

  function syncProfileUrlsToNetworkListing(profile) {
    if (!profile || typeof window.syncSelfUrlToNetworkListing !== "function") return;
    const hpUrl = String(profile.official_url || "").trim();
    const googleUrl = String(profile.google_maps_url || "").trim();
    const snsList = typeof getProfileSnsUrls === "function" ? getProfileSnsUrls(profile) : [];
    const snsUrl = snsList.length > 0 ? snsList.join("\n") : String(profile.sns_url || "").trim();
    if (!hpUrl && !googleUrl && !snsUrl) return;
    const shopId = getCurrentShopId() || "C001";
    const storeName = String(profile.store_name || getCurrentShopObj()?.info?.name || shopId).trim();
    // 画像不要：ホームページ・Googleマップ・SNS等のURLと基本情報だけで紹介先台帳（ご縁ネットワーク管理）へ自動掲載
    window.syncSelfUrlToNetworkListing(shopId, storeName, hpUrl, googleUrl, snsUrl, {
      mapDescription: String(profile.features || "").trim()
    }).catch((err) => {
      console.warn("設置店URLの紹介先台帳自動掲載エラー:", err);
    });
  }

  async function handleSaveProfile() {
    const profile = readProfileForm();
    if (!profile.store_name) {
      alert("店舗名を入力してください。");
      document.getElementById("ap-store-name")?.focus();
      return;
    }
    const badUrls = validateUrlInputs(profile);
    if (badUrls.length > 0) {
      alert(`URL形式が正しくない項目があります（https:// から入力してください）：\n・${badUrls.map((b) => b.label).join("\n・")}`);
      document.getElementById(badUrls[0].id)?.focus();
      return;
    }
    try {
      const data = await apiFetch("POST", "", { action: "save_profile", year: state.year, profile });
      state.profile = data.profile;
      syncProfileUrlsToNetworkListing(state.profile);
      const hasUrl = Boolean(state.profile?.official_url || state.profile?.google_maps_url || (typeof getProfileSnsUrls === "function" && getProfileSnsUrls(state.profile).length > 0));
      alert(hasUrl
        ? "✅ URLと店舗情報を保存しました。\n登録されたHP・Googleマップ・SNS情報をもとに、紹介先企業・店舗一覧（ご縁ネットワーク）へも自動掲載されました（画像不要）。"
        : "✅ 動画企画用の店舗情報を保存しました。");
      renderUI();
    } catch (err) {
      alert("保存エラー: " + err.message);
    }
  }

  async function handleGenerateAnnualPlan(forceRegenerate = false, targetQuarter = 0, targetMonth = 0) {
    if (state.generating || state.lookingUpUrls) return;
    const isSingleMonthMode = Number.isInteger(targetMonth) && targetMonth >= 1 && targetMonth <= 12;
    const isQuarterMode = !isSingleMonthMode && targetQuarter >= 1 && targetQuarter <= 4;
    const quarterGroups = buildQuarterGroups(state.startMonth);
    const activeGroup = isQuarterMode ? quarterGroups[targetQuarter - 1] : null;
    const quarterMonths = isSingleMonthMode
      ? [targetMonth]
      : (activeGroup ? activeGroup.months : buildOrderedMonthsFromStart(state.startMonth));
    const quarterLabel = isSingleMonthMode
      ? `${targetMonth}月分（4本）`
      : (activeGroup ? `${activeGroup.title}・12本` : "年間48本（12ヶ月）");

    let profile = cleanUnconfirmedProfileFields(
      (document.getElementById("ap-official-url") || document.querySelector(".ap-retail-product-card"))
        ? readProfileForm()
        : (state.profile || buildDefaultProfileFromExistingShop())
    );
    const isRetailMode = Boolean(window.GoenRetailAnnualPlan && window.GoenRetailAnnualPlan.isRetailProfile(profile));
    const validRetailProducts = isRetailMode
      ? (Array.isArray(profile.retail_products) ? profile.retail_products.filter((p) => p && String(p.name || "").trim()) : [])
      : [];
    if (isRetailMode && validRetailProducts.length === 0) {
      alert("まず STEP 1 で動画制作する商品（例：米、いちご、焼き芋、駄菓子、味噌、弁当）を1つ以上入力してください。");
      document.querySelector(".ap-rp-name")?.focus();
      return;
    }
    const badUrls = validateUrlInputs(profile);
    if (badUrls.length > 0) {
      state.profileFormOpen = true;
      state.profile = profile;
      renderUI();
      alert(`URL形式が正しくない項目があります（https:// から入力してください）：\n・${badUrls.map((b) => b.label).join("\n・")}`);
      document.getElementById(badUrls[0].id)?.focus();
      return;
    }

    const hasAnyUrl = Boolean(profile.official_url || profile.google_maps_url || profile.sns_url);
    if (!hasAnyUrl && !profile.store_name) {
      state.profileFormOpen = true;
      renderUI();
      alert("公式ホームページ・Googleマップ・SNSのいずれかのURLをご入力ください。");
      document.getElementById("ap-official-url")?.focus();
      return;
    }

    const existingPlansAll = Array.isArray(state.planDoc?.plans) ? state.planDoc.plans : [];
    const existingTargetCount = existingPlansAll.filter((p) => quarterMonths.includes(Number(p.month))).length;
    if (existingTargetCount > 0 && !forceRegenerate) {
      const ok = confirm(
        `${quarterLabel} の企画はすでに ${existingTargetCount} 本作成済みです。\n未確認の企画のみを最新の切り口で再提案しますか？\n（※確認済み・修正希望・手動編集した企画は保護され、上書きされません）`
      );
      if (!ok) return;
      forceRegenerate = true;
    }

    state.profile = profile;
    state.generating = true;
    state.error = "";
    state.lookupError = "";
    renderUI();

    // 入力されたURL・プロフィールを調査開始前に即時保存（調査中のエラーや再読込でも消えないようにする）
    try {
      const preSaved = await apiFetch("POST", "", { action: "save_profile", year: state.year, profile });
      syncProfileUrlsToNetworkListing(preSaved?.profile || profile);
    } catch (_) {}

    try {
      // 小売店専用モードで商品が登録済みの場合は、登録商品×販売期間×切り口を最優先するためURL調査をスキップして高速生成
      if (!isRetailMode && (!profile.features || !profile.main_products || !profile.custom_sns_strategy) && (hasAnyUrl || profile.store_name)) {
        try {
          let researchData = { fetched_text: "", web_research_notes: "", url_checks: null };
          for (let rAttempt = 1; rAttempt <= 2; rAttempt++) {
            state.generatingProgress = rAttempt === 1
              ? "① 公式HP・Googleマップ/予約サイトの口コミ・SNSトレンドを3軸で徹底調査中…"
              : "① 3軸調査の通信が混み合っているため自動再試行中（2/2）…";
            renderUI();
            try {
              researchData = await apiFetch("POST", "", {
                action: "lookup_urls",
                stage: "research",
                year: state.year,
                retry_count: rAttempt - 1,
                profile
              });
              break;
            } catch (_) {
              if (rAttempt < 2) await new Promise((r) => setTimeout(r, 1000));
            }
          }

          let lookupData = null;
          let lastSynthErr = null;
          for (let sAttempt = 1; sAttempt <= 2; sAttempt++) {
            state.generatingProgress = sAttempt === 1
              ? "② 小分類・独自性・口コミ反映のオーダーメイドSNS戦略を設計中…"
              : "② オーダーメイドSNS戦略の設計を自動再試行中（2/2）…";
            renderUI();
            try {
              lookupData = await apiFetch("POST", "", {
                action: "lookup_urls",
                stage: "synthesize",
                year: state.year,
                retry_count: sAttempt - 1,
                profile,
                research: {
                  fetched_text: researchData.fetched_text || "",
                  web_research_notes: researchData.web_research_notes || "",
                  url_checks: researchData.url_checks || null
                }
              });
              break;
            } catch (sErr) {
              lastSynthErr = sErr;
              if (sAttempt < 2) await new Promise((r) => setTimeout(r, 1000));
            }
          }
          if (!lookupData) throw lastSynthErr || new Error("戦略設計がタイムアウトしました");

          const ext = lookupData.extracted || {};
          profile = {
            ...profile,
            official_url: profile.official_url || ext.official_url || "",
            google_maps_url: profile.google_maps_url || ext.google_maps_url || "",
            sns_url: profile.sns_url || ext.sns_url || "",
            sns_urls: (profile.sns_urls && profile.sns_urls.length > 0) ? profile.sns_urls : (ext.sns_url ? [ext.sns_url] : []),
            address: profile.address || ext.address || "",
            features: profile.features || ext.features || "",
            main_products: profile.main_products || ext.main_products || "",
            price_range: profile.price_range || ext.price_range || "",
            target_customers: profile.target_customers || ext.target_customers || "",
            seasonal_events: profile.seasonal_events || ext.seasonal_events || "",
            custom_sns_strategy: ext.custom_sns_strategy || profile.custom_sns_strategy || null
          };
          state.profile = profile;
          if (lookupData.snsStrategy) state.snsStrategy = lookupData.snsStrategy;
          state.urlChecks = lookupData.url_checks || null;
          if (lookupData.insufficient_info) {
            state.profileFormOpen = true;
            state.manualDetailsOpen = true;
            state.lookupMessage = "";
            const guideMsg =
              "InstagramなどのSNSはログイン制限により自動読取できなかったため、質の低い企画を防ぐため48本生成を停止しました。\n\n" +
              "👇 開いた下の入力欄（コンセプト・特徴／主力商品・メニュー）に、Instagramのプロフィール文や扱っている商品・特徴を2〜3行コピペ（または公式HP／GoogleマップURLを追加）してから、もう一度「年間48本企画を提案してもらう」を押してください。";
            state.lookupError = guideMsg.replace(/\n+/g, " ");
            state.generating = false;
            state.generatingProgress = "";
            renderUI();
            setTimeout(() => {
              const featEl = document.getElementById("ap-features");
              if (featEl) {
                featEl.scrollIntoView({ behavior: "smooth", block: "center" });
                featEl.focus();
              }
            }, 120);
            alert("⚠️ " + guideMsg);
            return;
          }
          state.lookupMessage = `✅ AIが公式HP・口コミ・SNSの3軸調査を完了し、貴店専用の小分類・独自性SNS戦略を策定しました。${lookupData.summary_note ? `（${lookupData.summary_note}）` : ""}`;
        } catch (lookupErr) {
          // 2回リトライしても調査が完了できなかった場合のみ、大分類SNS戦略でフォールバック
          state.lookupError = "一部のURL調査が混み合ったため、業種別SNS戦略から提案を作成しました（再実行すると最新調査で上書きできます）。";
        }
      }

      // ③ 重複ゼロの企画設計図を作成（単月4本・四半期12本モードは1回のみ・既存他月の企画を重複禁止リストに渡す）
      let annualBlueprint = {};
      if (isSingleMonthMode || isQuarterMode) {
        const minExpectedBp = isSingleMonthMode ? 3 : 8;
        const otherMonthTopics = existingPlansAll
          .filter((p) => !quarterMonths.includes(Number(p.month)))
          .map((p) => ({ main_subject: p.strategy_tag || "", theme_title: p.title || "" }))
          .filter((x) => x.theme_title);
        for (let bpAttempt = 1; bpAttempt <= 2; bpAttempt++) {
          state.generatingProgress = bpAttempt === 1
            ? `${quarterLabel} の重複ゼロ企画設計図を作成中…`
            : `${quarterLabel} の設計図を自動再試行中（2/2）…`;
          renderUI();
          try {
            const bpQ = await apiFetch("POST", "", {
              action: "generate_blueprint",
              year: state.year,
              quarter: isQuarterMode ? targetQuarter : 0,
              months: quarterMonths,
              retry_count: bpAttempt - 1,
              avoid_topics: otherMonthTopics,
              profile
            });
            if (bpQ?.blueprint && Object.keys(bpQ.blueprint).length >= minExpectedBp) {
              Object.assign(annualBlueprint, bpQ.blueprint);
              break;
            }
          } catch (bpErr) {
            if (String(bpErr?.message || "").includes("未確認")) {
              state.profileFormOpen = true;
              state.manualDetailsOpen = true;
              throw bpErr;
            }
            if (bpAttempt < 2) await new Promise((r) => setTimeout(r, 1000));
          }
        }
        if (Object.keys(annualBlueprint).length < minExpectedBp) annualBlueprint = null;
      } else {
        for (let bpAttempt = 1; bpAttempt <= 2; bpAttempt++) {
          state.generatingProgress = bpAttempt === 1
            ? "③-1 前半1〜6月（24種類）の重複ゼロ企画設計図を作成中…"
            : "③-1 前半24種類の企画設計図を自動再試行中（2/2）…";
          renderUI();
          try {
            const bp1 = await apiFetch("POST", "", {
              action: "generate_blueprint",
              year: state.year,
              half: 1,
              retry_count: bpAttempt - 1,
              profile
            });
            if (bp1?.blueprint && Object.keys(bp1.blueprint).length >= 16) {
              Object.assign(annualBlueprint, bp1.blueprint);
              break;
            }
          } catch (bpErr) {
            if (String(bpErr?.message || "").includes("未確認")) {
              state.profileFormOpen = true;
              state.manualDetailsOpen = true;
              throw bpErr;
            }
            if (bpAttempt < 2) await new Promise((r) => setTimeout(r, 1000));
          }
        }
        const firstHalfList = Object.values(annualBlueprint);
        for (let bpAttempt = 1; bpAttempt <= 2; bpAttempt++) {
          state.generatingProgress = bpAttempt === 1
            ? "③-2 前半と一切被らない後半7〜12月（24種類）の企画設計図を作成中…"
            : "③-2 後半24種類の企画設計図を自動再試行中（2/2）…";
          renderUI();
          try {
            const bp2 = await apiFetch("POST", "", {
              action: "generate_blueprint",
              year: state.year,
              half: 2,
              retry_count: bpAttempt - 1,
              avoid_topics: firstHalfList,
              profile
            });
            if (bp2?.blueprint && Object.keys(bp2.blueprint).length >= 16) {
              Object.assign(annualBlueprint, bp2.blueprint);
              break;
            }
          } catch (bpErr) {
            if (String(bpErr?.message || "").includes("未確認")) {
              state.profileFormOpen = true;
              state.manualDetailsOpen = true;
              throw bpErr;
            }
            if (bpAttempt < 2) await new Promise((r) => setTimeout(r, 1000));
          }
        }
        if (Object.keys(annualBlueprint).length < 24) annualBlueprint = null;
      }

      const totalTargetPlans = quarterMonths.length * 4;
      const batches = quarterMonths.map((m) => ({
        label: `${m}月分`,
        months: [m]
      }));
      for (let i = 0; i < batches.length; i++) {
        const b = batches[i];
        let succeeded = false;
        let lastErr = null;
        for (let attempt = 1; attempt <= 3; attempt++) {
          state.generatingProgress = attempt === 1
            ? `${b.label}（4本）を作成中…（${i * 4}/${totalTargetPlans}本完了）`
            : `${b.label} の通信が混み合っているため自動再試行中（${attempt}/3回目・${i * 4}/${totalTargetPlans}本完了）…`;
          renderUI();
          try {
            const data = await apiFetch("POST", "", {
              action: "generate",
              year: state.year,
              retry_count: attempt - 1,
              profile,
              months: b.months,
              blueprint: annualBlueprint,
              force_regenerate: true,
              preserve_edited: true
            });
            state.planDoc = data.plan;
            if (data.snsStrategy) state.snsStrategy = data.snsStrategy;
            succeeded = true;
            break;
          } catch (batchErr) {
            lastErr = batchErr;
            if (attempt < 3) {
              await new Promise((r) => setTimeout(r, 1200));
            }
          }
        }
        if (!succeeded) {
          throw lastErr || new Error(`${b.label}の生成がタイムアウトしました。`);
        }
      }
      state.profile = profile;
      state.profileFormOpen = true;
      if (isSingleMonthMode || isQuarterMode) {
        state.selectedMonth = quarterMonths[0];
        state.viewMode = "month";
      }
      alert(`✨ ${quarterLabel} のSNS動画企画を提案・保存しました！\n各企画をご確認のうえ、「✔ 確認済み」または「✏️ 修正希望」をお選びください。`);
    } catch (err) {
      const rawMsg = String(err?.message || "");
      state.error = /timeout|aborted/i.test(rawMsg)
        ? "AIサーバーが混み合い一時的にタイムアウトしました。すでに生成できた月分は保存されています。もう一度ボタンを押すと続きから安全に生成できます。"
        : (rawMsg || "AI企画提案に失敗しました。");
      alert("⚠️ " + state.error);
    } finally {
      state.generating = false;
      state.generatingProgress = "";
      renderUI();
    }
  }

  async function handleQuickStatus(planNo, nextStatus, revisionNote) {
    try {
      const payload = {
        year: state.year,
        plan_no: planNo,
        review_status: nextStatus
      };
      if (revisionNote !== undefined) payload.revision_note = revisionNote;
      const data = await apiFetch("PATCH", "", payload);
      state.planDoc = data.plan;
      renderUI();
      if (state.activeDetailPlanNo === planNo) {
        renderDetailModal(planNo);
      }
    } catch (err) {
      alert("更新エラー: " + err.message);
    }
  }

  async function handleSaveRevisionAndAiApply(planNo, runAi) {
    const noteEl = document.getElementById("ap-detail-revision-note");
    const note = noteEl ? noteEl.value.trim() : "";
    if (!note) {
      alert("修正内容をご入力ください。");
      noteEl?.focus();
      return;
    }
    const aiBtn = document.getElementById("ap-btn-ai-revise");
    if (aiBtn) aiBtn.disabled = true;
    try {
      if (runAi) {
        if (aiBtn) aiBtn.textContent = "⏳ AIが修正案を作成中…";
        const data = await apiFetch("POST", "", {
          action: "ai_revise_item",
          year: state.year,
          plan_no: planNo,
          revision_note: note
        });
        state.planDoc = data.plan;
        renderUI();
        renderDetailModal(planNo);
        alert("✨ 修正希望を反映した新しい企画を作成しました。内容をご確認のうえ「確認済み」を押してください。");
      } else {
        await handleQuickStatus(planNo, "revision_requested", note);
        alert("✏️ 修正希望を保存しました。");
      }
    } catch (err) {
      alert("エラー: " + err.message);
    } finally {
      if (aiBtn) {
        aiBtn.disabled = false;
        aiBtn.textContent = "✨ この修正希望をAIで即時反映する";
      }
    }
  }

  async function handleSaveDirectEdit(planNo) {
    const fields = {
      title: document.getElementById("ap-edit-title")?.value.trim() || "",
      purpose: document.getElementById("ap-edit-purpose")?.value.trim() || "",
      summary: document.getElementById("ap-edit-summary")?.value.trim() || "",
      story_40s: document.getElementById("ap-edit-story")?.value.trim() || "",
      images: [0, 1, 2, 3].map((i) => document.getElementById(`ap-edit-img-${i}`)?.value.trim() || ""),
      required_materials: document.getElementById("ap-edit-materials")?.value.trim() || "",
      narration: document.getElementById("ap-edit-narration")?.value.trim() || "",
      subtitles: document.getElementById("ap-edit-subtitles")?.value.trim() || "",
      caption: document.getElementById("ap-edit-caption")?.value.trim() || "",
      hashtags: document.getElementById("ap-edit-hashtags")?.value.trim() || ""
    };
    try {
      const data = await apiFetch("PATCH", "", {
        year: state.year,
        plan_no: planNo,
        fields
      });
      state.planDoc = data.plan;
      renderUI();
      renderDetailModal(planNo);
      alert("✅ 企画内容の編集を保存しました。");
    } catch (err) {
      alert("保存エラー: " + err.message);
    }
  }

  function closeDetailModal() {
    state.activeDetailPlanNo = null;
    const modal = document.getElementById("ap-detail-modal");
    if (modal) modal.remove();
  }

  function renderDetailModal(planNo, editMode = false) {
    const existing = document.getElementById("ap-detail-modal");
    if (existing) existing.remove();
    const item = (state.planDoc?.plans || []).find((p) => Number(p.plan_no) === Number(planNo));
    if (!item) return;
    state.activeDetailPlanNo = Number(planNo);
    const meta = statusMeta(item.review_status);
    const images = Array.isArray(item.images) ? item.images : ["", "", "", ""];

    const overlay = document.createElement("div");
    overlay.id = "ap-detail-modal";
    overlay.style.cssText =
      "position:fixed;inset:0;background:rgba(15,23,42,0.62);z-index:9999;display:flex;align-items:center;justify-content:center;padding:14px;overflow-y:auto;";
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeDetailModal();
    });

    overlay.innerHTML = `
      <div style="background:#fff;border-radius:14px;max-width:760px;width:100%;max-height:92vh;overflow-y:auto;box-shadow:0 20px 50px rgba(0,0,0,0.28);">
        <div style="position:sticky;top:0;background:#0f172a;color:#fff;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:10px;z-index:2;">
          <div>
            <div style="font-size:11.5px;color:#7dd3fc;font-weight:700;">
              ${state.year}年 ${item.month}月（第${item.slot_in_month || ((item.plan_no - 1) % 4) + 1}本）｜企画 #${String(item.plan_no).padStart(2, "0")} ｜ 40秒（画像4枚×10秒）
            </div>
            <h3 style="margin:4px 0 0;font-size:16px;font-weight:800;line-height:1.4;">${esc(item.title)}</h3>
          </div>
          <button type="button" id="ap-modal-close" style="background:rgba(255,255,255,0.16);color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:800;cursor:pointer;">✕ 閉じる</button>
        </div>

        <div style="padding:18px 20px;">
          <!-- ステータス＆クイック操作 -->
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px;margin-bottom:16px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:12px;font-weight:800;padding:4px 12px;border-radius:999px;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};">
                ${meta.icon} ${meta.label}
              </span>
              ${item.last_revision_request ? `<span style="font-size:11px;color:#0369a1;font-weight:700;">✨ AI修正反映済み（再確認してください）</span>` : ""}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" id="ap-modal-approve" class="btn btn-primary btn-sm" style="background:#16a34a;border:none;font-weight:800;">✔ 確認済みにする</button>
              <button type="button" id="ap-modal-toggle-edit" class="btn btn-secondary btn-sm" style="font-weight:700;">${editMode ? "閲覧表示へ戻る" : "📝 内容を直接編集"}</button>
            </div>
          </div>

          ${editMode ? `
            <div style="display:flex;flex-direction:column;gap:12px;">
              <div><label class="form-label">動画タイトル</label><input id="ap-edit-title" class="form-input" value="${esc(item.title)}"></div>
              <div><label class="form-label">動画の目的</label><input id="ap-edit-purpose" class="form-input" value="${esc(item.purpose)}"></div>
              <div><label class="form-label">企画の概要</label><textarea id="ap-edit-summary" class="form-textarea" rows="2">${esc(item.summary)}</textarea></div>
              <div><label class="form-label">40秒のストーリー構成</label><textarea id="ap-edit-story" class="form-textarea" rows="3">${esc(item.story_40s)}</textarea></div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:10px;">
                ${[0, 1, 2, 3].map((i) => `
                  <div>
                    <label class="form-label">画像${i + 1}（${i * 10}〜${(i + 1) * 10}秒）</label>
                    <textarea id="ap-edit-img-${i}" class="form-textarea" rows="2">${esc(images[i] || "")}</textarea>
                  </div>
                `).join("")}
              </div>
              <div><label class="form-label">必要な写真・素材</label><textarea id="ap-edit-materials" class="form-textarea" rows="2">${esc(item.required_materials)}</textarea></div>
              <div><label class="form-label">ナレーション</label><textarea id="ap-edit-narration" class="form-textarea" rows="3">${esc(item.narration)}</textarea></div>
              <div><label class="form-label">画面字幕</label><textarea id="ap-edit-subtitles" class="form-textarea" rows="3">${esc(item.subtitles)}</textarea></div>
              <div><label class="form-label">SNS投稿用キャプション</label><textarea id="ap-edit-caption" class="form-textarea" rows="3">${esc(item.caption)}</textarea></div>
              <div><label class="form-label">ハッシュタグ</label><input id="ap-edit-hashtags" class="form-input" value="${esc(item.hashtags)}"></div>
              <div style="text-align:right;margin-top:6px;">
                <button type="button" id="ap-modal-save-edit" class="btn btn-primary">💾 編集内容を保存する</button>
              </div>
            </div>
          ` : `
            <div style="display:flex;flex-direction:column;gap:14px;font-size:13.5px;line-height:1.65;color:#1e293b;">
              <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;">
                <strong style="color:#1d4ed8;">🎯 動画の目的（SNS推薦獲得 × 来店獲得）</strong>
                <div style="margin-top:4px;">${esc(item.purpose || "—")}</div>
              </div>
              ${item.growth_strategy && Object.values(item.growth_strategy).some(Boolean) ? `
                <div style="background:#f8fafc;border:1.5px solid #0284c7;border-radius:10px;padding:12px 14px;">
                  <strong style="color:#0369a1;font-size:13px;">📈 SNS推薦獲得 × 来店獲得 7項目戦略設計</strong>
                  <div style="display:grid;grid-template-columns:1fr;gap:6px;margin-top:8px;font-size:12.5px;">
                    <div><strong>1. 狙う視聴者：</strong>${esc(item.growth_strategy.target_viewer || "—")}</div>
                    <div><strong>2. 狙う興味・関心：</strong>${esc(item.growth_strategy.target_interest || "—")}</div>
                    <div><strong>3. SNSのAIに評価される根拠：</strong>${esc(item.growth_strategy.ai_algorithm_basis || "—")}</div>
                    <div><strong>4. 視聴・保存・シェアを促す要素：</strong>${esc(item.growth_strategy.engagement_triggers || "—")}</div>
                    <div><strong>5. 店舗に興味を持たせる理由：</strong>${esc(item.growth_strategy.store_interest_reason || "—")}</div>
                    <div><strong>6. 来店につなげる仕掛け：</strong>${esc(item.growth_strategy.visit_conversion_mechanism || "—")}</div>
                    <div><strong>7. 投稿後に検証する指標：</strong>${esc(item.growth_strategy.post_verification_metrics || "—")}</div>
                  </div>
                </div>
              ` : ""}
              <div>
                <strong>📋 企画の概要</strong>
                <div style="margin-top:4px;white-space:pre-wrap;">${esc(item.summary || "—")}</div>
              </div>
              <div>
                <strong>⏱ 40秒のストーリー構成</strong>
                <div style="margin-top:4px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;white-space:pre-wrap;">${esc(item.story_40s || "—")}</div>
              </div>
              <div>
                <strong>🖼️ 画像1〜4の具体的な説明（各10秒）</strong>
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:10px;margin-top:6px;">
                  ${[0, 1, 2, 3].map((i) => `
                    <div style="background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;">
                      <div style="font-size:11.5px;font-weight:800;color:#0284c7;margin-bottom:4px;">画像${i + 1}（${i * 10}〜${(i + 1) * 10}秒）</div>
                      <div style="font-size:12.5px;">${esc(images[i] || "—")}</div>
                    </div>
                  `).join("")}
                </div>
              </div>
              <div>
                <strong>📷 必要な写真・素材</strong>
                <div style="margin-top:4px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px 12px;white-space:pre-wrap;">${esc(item.required_materials || "—")}</div>
              </div>
              <div>
                <strong>🎙️ ナレーション</strong>
                <div style="margin-top:4px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;white-space:pre-wrap;">${esc(item.narration || "—")}</div>
              </div>
              <div>
                <strong>💬 画面字幕</strong>
                <div style="margin-top:4px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;white-space:pre-wrap;">${esc(item.subtitles || "—")}</div>
              </div>
              <div>
                <strong>📱 SNS投稿用キャプション</strong>
                <div style="margin-top:4px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;white-space:pre-wrap;">${esc(item.caption || "—")}</div>
              </div>
              <div>
                <strong>🏷️ ハッシュタグ</strong>
                <div style="margin-top:4px;color:#0284c7;font-weight:700;">${esc(item.hashtags || "—")}</div>
              </div>
            </div>
          `}

          <!-- 修正希望エリア -->
          <div style="margin-top:20px;padding-top:16px;border-top:2px solid #e2e8f0;">
            <label class="form-label" for="ap-detail-revision-note" style="font-weight:800;color:#92400e;">✏️ 修正希望・変更のご要望（ある場合のみ入力）</label>
            <textarea id="ap-detail-revision-note" class="form-textarea" rows="3" placeholder="例：〇〇メニューではなく季節限定の△△を主役にしてほしい、ファミリー向けのトーンに変えてほしい等">${esc(item.revision_note || "")}</textarea>
            <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;">
              <button type="button" id="ap-btn-save-revision" class="btn btn-secondary btn-sm" style="background:#fef3c7;color:#92400e;border:1px solid #f59e0b;font-weight:800;">
                ✏️ 修正希望として保存する
              </button>
              <button type="button" id="ap-btn-ai-revise" class="btn btn-primary btn-sm" style="background:#0284c7;border:none;font-weight:800;">
                ✨ この修正希望をAIで即時反映する
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    document.getElementById("ap-modal-close")?.addEventListener("click", closeDetailModal);
    document.getElementById("ap-modal-approve")?.addEventListener("click", () => handleQuickStatus(item.plan_no, "approved"));
    document.getElementById("ap-modal-toggle-edit")?.addEventListener("click", () => renderDetailModal(item.plan_no, !editMode));
    document.getElementById("ap-modal-save-edit")?.addEventListener("click", () => handleSaveDirectEdit(item.plan_no));
    document.getElementById("ap-btn-save-revision")?.addEventListener("click", () => handleSaveRevisionAndAiApply(item.plan_no, false));
    document.getElementById("ap-btn-ai-revise")?.addEventListener("click", () => handleSaveRevisionAndAiApply(item.plan_no, true));
  }

  function renderPlanCard(item) {
    const meta = statusMeta(item.review_status);
    const images = Array.isArray(item.images) ? item.images : [];
    return `
      <div style="background:#fff;border:1.5px solid ${item.review_status === "approved" ? "#86efac" : item.review_status === "revision_requested" ? "#fcd34d" : "#e2e8f0"};border-radius:12px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px;box-shadow:0 2px 8px rgba(15,23,42,0.04);">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <span style="font-size:11.5px;font-weight:800;background:#0f172a;color:#fff;padding:3px 9px;border-radius:6px;">
              ${item.month}月 #${String(item.plan_no).padStart(2, "0")}
            </span>
            <span style="font-size:11.5px;font-weight:800;padding:3px 10px;border-radius:999px;background:${meta.bg};color:${meta.color};border:1px solid ${meta.border};">
              ${meta.icon} ${meta.label}
            </span>
          </div>
          ${item.strategy_tag || item.target_audience ? `
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:7px;">
              ${item.strategy_tag ? `<span style="font-size:10.5px;font-weight:800;background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;padding:2px 7px;border-radius:6px;">🎯 ${esc(item.strategy_tag)}</span>` : ""}
              ${item.target_audience ? `<span style="font-size:10.5px;font-weight:700;background:#f8fafc;color:#475569;border:1px solid #cbd5e1;padding:2px 7px;border-radius:6px;">👤 ${esc(item.target_audience)}</span>` : ""}
            </div>
          ` : ""}
          <h4 style="margin:0 0 6px;font-size:15px;font-weight:800;color:#0f172a;line-height:1.45;">${esc(item.title)}</h4>
          <p style="margin:0 0 8px;font-size:12px;color:#0369a1;font-weight:700;">🎯 ${esc(item.purpose)}</p>
          <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.55;">${esc(item.summary)}</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;font-size:11.5px;color:#334155;line-height:1.5;">
            <strong>🖼️ 40秒構成（画像4枚×10秒）:</strong><br>
            1) ${esc((images[0] || "").slice(0, 48))}<br>
            2) ${esc((images[1] || "").slice(0, 48))}
          </div>
          ${item.revision_note ? `
            <div style="margin-top:8px;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;padding:7px 10px;font-size:11.5px;color:#92400e;">
              <strong>✏️ 修正希望:</strong> ${esc(item.revision_note)}
            </div>
          ` : ""}
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:8px;border-top:1px solid #f1f5f9;">
          <button type="button" class="btn btn-secondary btn-sm ap-open-detail" data-plan-no="${item.plan_no}" style="flex:1;min-width:110px;font-weight:700;">
            📄 企画を確認
          </button>
          ${item.review_status !== "approved" ? `
            <button type="button" class="btn btn-primary btn-sm ap-quick-approve" data-plan-no="${item.plan_no}" style="flex:1;min-width:100px;background:#16a34a;border:none;font-weight:800;">
              ✔ 確認済み
            </button>
          ` : `
            <button type="button" class="btn btn-secondary btn-sm ap-open-detail" data-plan-no="${item.plan_no}" style="flex:1;min-width:100px;color:#92400e;">
              ✏️ 修正希望
            </button>
          `}
        </div>
      </div>
    `;
  }

  const INDUSTRY_FORM_GUIDES = {
    "宿泊施設": {
      guideTitle: "🏨 宿泊施設向けの入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "宿のコンセプト・アクセス・館内設備の売り",
      featuresHint: "思いつく項目だけでOKです（コンセプト／駅・ICからのアクセス／駐車場／ベッド・大浴場・Wi-Fiなど）",
      featuresPlaceholder: "【コンセプト】ビジネスにも那須観光にも便利な駅近ホテル\n【アクセス】那須塩原駅西口より徒歩〇分・無料駐車場完備\n【設備】全室シモンズベッド、大浴場、無料Wi-Fi、コインランドリー",
      featuresChips: [
        { label: "+ コンセプト", text: "【コンセプト】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" },
        { label: "+ 館内設備・こだわり", text: "【館内設備】" }
      ],
      productsLabel: "客室タイプ・朝食／レストラン・人気プラン",
      productsHint: "動画で紹介したい部屋・食事・プランを箇条書きでOKです",
      productsPlaceholder: "【客室】シングル・ツイン・デラックスルーム\n【朝食・レストラン】地元卵の卵かけごはん朝食、ランチ・ディナー\n【プラン・その他】早割プラン、連泊プラン、会議室・宴会場",
      productsChips: [
        { label: "+ 客室タイプ", text: "【客室】" },
        { label: "+ 朝食・レストラン", text: "【朝食・レストラン】" },
        { label: "+ 人気プラン・宴会", text: "【プラン・その他】" }
      ],
      priceLabel: "宿泊料金・レストラン料金の目安",
      pricePlaceholder: "例: 1泊素泊まり7,000円〜 / 朝食付9,800円〜 / ランチ1,200円〜",
      targetLabel: "よく利用されるお客様（タップで追加）",
      targetPlaceholder: "例: 出張ビジネス客、那須観光客、ファミリー、カップル",
      targetChips: ["出張ビジネス客", "那須・周辺観光客", "ファミリー・子連れ", "カップル・夫婦", "団体・宴会・会議", "地元リピーター"],
      seasonalLabel: "季節ごとの見どころ・限定プラン・イベント",
      seasonalPlaceholder: "例: 春のいちご・桜観光、夏の避暑・プール、秋の紅葉、冬の温泉・忘年会・クリスマス"
    },
    "飲食店": {
      guideTitle: "🍽️ 飲食店向けの入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "お店のコンセプト・立地・こだわり（食材・空間）",
      featuresHint: "お店の雰囲気・アクセス・駐車場・個室・食材のこだわりなど",
      featuresPlaceholder: "【コンセプト】地元食材を使った創作和食\n【アクセス】駅徒歩5分・駐車場10台\n【空間】カウンター席・個室あり、お子様歓迎",
      featuresChips: [
        { label: "+ コンセプト", text: "【コンセプト】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" },
        { label: "+ 空間・席・こだわり", text: "【空間・こだわり】" }
      ],
      productsLabel: "看板メニュー・人気料理・ドリンク・テイクアウト",
      productsHint: "動画で一番見せたい名物メニューやセット名を箇条書きでOKです",
      productsPlaceholder: "【看板メニュー】十割ざるそば、特製天丼\n【ランチ・コース】日替わりランチセット、宴会コース\n【ドリンク・その他】地酒飲み比べ、テイクアウト弁当",
      productsChips: [
        { label: "+ 看板メニュー", text: "【看板メニュー】" },
        { label: "+ ランチ・コース", text: "【ランチ・コース】" },
        { label: "+ ドリンク・テイクアウト", text: "【ドリンク・テイクアウト】" }
      ],
      priceLabel: "ランチ・ディナー予算の目安",
      pricePlaceholder: "例: ランチ1,200円〜 / ディナー3,500円〜",
      targetLabel: "よく来店されるお客様",
      targetPlaceholder: "例: 地元ファミリー、ランチ客、観光客、仕事帰りの方",
      targetChips: ["地元ファミリー", "平日ランチ客", "観光客", "カップル・女子会", "仕事帰り・飲み会", "おひとり様"],
      seasonalLabel: "季節限定メニュー・フェア・年中イベント",
      seasonalPlaceholder: "例: 春の限定パフェ、夏の冷やしメニュー、秋の新そば、冬の鍋・忘年会"
    },
    "小売店": {
      guideTitle: "🛍️ 小売店向けの入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "お店のコンセプト・立地・品揃えの強み",
      featuresHint: "どんなお店か・アクセス・試食やギフト包装などの強み",
      featuresPlaceholder: "【コンセプト】地元の逸品が揃うセレクトショップ\n【アクセス】駅ビル1F・駐車場あり\n【強み】ギフト包装無料、全国発送対応",
      featuresChips: [
        { label: "+ コンセプト", text: "【コンセプト】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" },
        { label: "+ 品揃え・サービスの強み", text: "【強み】" }
      ],
      productsLabel: "売れ筋商品・人気アイテム・ギフトセット",
      productsHint: "動画で紹介したい定番商品やおすすめアイテム",
      productsPlaceholder: "【定番人気】自家製チーズケーキ、地元ドリップコーヒー\n【ギフト】季節の詰め合わせボックス",
      productsChips: [
        { label: "+ 定番人気商品", text: "【定番人気】" },
        { label: "+ ギフト・お土産", text: "【ギフト】" },
        { label: "+ 限定・新商品", text: "【限定・新商品】" }
      ],
      priceLabel: "商品価格帯の目安",
      pricePlaceholder: "例: 500円〜3,000円（ギフト箱2,500円〜）",
      targetLabel: "よく来店されるお客様",
      targetPlaceholder: "例: 地元主婦層、観光客のお土産需要、贈り物探しの方",
      targetChips: ["地元リピーター", "観光客（お土産）", "ギフト・贈り物需要", "ファミリー", "20〜40代女性"],
      seasonalLabel: "季節商品・セール・ギフトシーズン",
      seasonalPlaceholder: "例: バレンタイン、母の日、お中元・夏ギフト、ハロウィン、クリスマス・お歳暮"
    },
    "観光施設": {
      guideTitle: "🎡 観光施設向けの入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "施設のコンセプト・見どころ・アクセス・設備",
      featuresHint: "規模・景観・ICからの距離・駐車場・雨天OKなどの強み",
      featuresPlaceholder: "【コンセプト】自然と動物にふれあえる体験型牧場\n【アクセス】那須ICから車で10分・大型駐車場無料\n【設備】ベビーカーOK、屋内体験施設あり",
      featuresChips: [
        { label: "+ コンセプト", text: "【コンセプト】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" },
        { label: "+ 設備・見どころ", text: "【設備・見どころ】" }
      ],
      productsLabel: "人気体験・見どころスポット・グルメ／売店",
      productsHint: "動画で映える体験・アトラクション・名物グルメなど",
      productsPlaceholder: "【人気体験】エサやり体験、手作りバター教室\n【見どころ】展望テラス、花畑\n【グルメ・売店】濃厚ソフトクリーム、限定お土産",
      productsChips: [
        { label: "+ 人気体験・アクティビティ", text: "【人気体験】" },
        { label: "+ 見どころ・映えスポット", text: "【見どころ】" },
        { label: "+ グルメ・売店", text: "【グルメ・売店】" }
      ],
      priceLabel: "入場料・体験料金の目安",
      pricePlaceholder: "例: 入場無料（体験500円〜） / 大人1,500円・子ども800円",
      targetLabel: "よく来場されるお客様（タップで追加）",
      targetPlaceholder: "例: 子連れファミリー、カップル、シニア旅行客、ペット連れ",
      targetChips: ["子連れファミリー", "カップル・デート", "シニア・団体旅行", "ペット連れ", "インバウンド観光客"],
      seasonalLabel: "季節の見どころ・限定イベント",
      seasonalPlaceholder: "例: 春の花まつり・GW、夏休みナイトイベント、秋の紅葉・収穫祭、冬のイルミネーション"
    },
    "農産物直売所": {
      guideTitle: "🥬 農産物直売所向けの入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "産地の強み・立地・生産者のこだわり",
      featuresHint: "朝採れ鮮度・地元農家数・アクセス・駐車場・併設カフェなど",
      featuresPlaceholder: "【強み】地元農家120軒から毎朝届く朝採れ野菜\n【アクセス】国道沿い・駐車場50台完備\n【併設】ジェラート売店・食堂あり",
      featuresChips: [
        { label: "+ 鮮度・産地の強み", text: "【強み】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" },
        { label: "+ 併設施設・イベント", text: "【併設施設】" }
      ],
      productsLabel: "旬の野菜・果物・加工品・地元お土産",
      productsHint: "人気の農産物や手作り惣菜・スイーツなど",
      productsPlaceholder: "【青果】朝採れいちご、高原とうもろこし、地元新米\n【加工品・惣菜】手作り漬物、焼きたてパン、ジャム",
      productsChips: [
        { label: "+ 旬の野菜・果物", text: "【青果】" },
        { label: "+ 惣菜・加工品", text: "【加工品・惣菜】" },
        { label: "+ お米・お土産", text: "【お米・お土産】" }
      ],
      priceLabel: "価格帯の目安",
      pricePlaceholder: "例: 野菜1袋150円〜 / いちご1パック600円〜",
      targetLabel: "よく来店されるお客様",
      targetPlaceholder: "例: 地元主婦層、ドライブ観光客、道の駅巡りファン",
      targetChips: ["地元の買い物客", "ドライブ観光客", "ファミリー", "シニア層", "飲食店仕入れ"],
      seasonalLabel: "春夏秋冬の旬カレンダー・収穫祭",
      seasonalPlaceholder: "例: 春のいちご・山菜、夏のとうもろこし・枝豆、秋の新米・梨・りんご、冬の鍋野菜・餅つき"
    },
    "神社仏閣": {
      guideTitle: "⛩️ 神社仏閣向けの入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "ご由緒・ご利益・境内の見どころ・アクセス",
      featuresHint: "歴史・主なご利益・境内の自然や建築・駐車場など",
      featuresPlaceholder: "【ご由緒・ご利益】創建〇〇年、縁結び・商売繁盛・家内安全\n【見どころ】樹齢300年の御神木、季節の花手水\n【アクセス】駅より車10分・参拝者駐車場あり",
      featuresChips: [
        { label: "+ ご由緒・ご利益", text: "【ご由緒・ご利益】" },
        { label: "+ 境内の見どころ", text: "【見どころ】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" }
      ],
      productsLabel: "参拝案内・御朱印・授与品（お守り）・祈祷",
      productsHint: "動画で紹介したい御朱印・お守り・境内体験など",
      productsPlaceholder: "【御朱印】月替わり限定御朱印、切り絵御朱印\n【授与品】縁結びお守り、絵馬、おみくじ\n【ご祈祷】安産祈願・七五三・厄除け",
      productsChips: [
        { label: "+ 御朱印", text: "【御朱印】" },
        { label: "+ お守り・授与品", text: "【授与品】" },
        { label: "+ ご祈祷・体験", text: "【ご祈祷・体験】" }
      ],
      priceLabel: "初穂料・拝観料の目安",
      pricePlaceholder: "例: 参拝無料 / 御朱印500円〜 / お守り800円〜",
      targetLabel: "主な参拝者（タップで追加）",
      targetPlaceholder: "例: 御朱印巡りファン、地域住民、観光客、七五三・安産祈願のご家族",
      targetChips: ["御朱印巡りファン", "地域住民", "観光客", "カップル・縁結び希望", "ご家族（七五三・お宮参り）"],
      seasonalLabel: "年中行事・季節の祭事・境内の自然",
      seasonalPlaceholder: "例: 初詣・節分、春の桜・例大祭、夏の風鈴・夏越大祓、秋の紅葉・七五三"
    }
  };

  function getIndustryGuide(planIndustry) {
    return INDUSTRY_FORM_GUIDES[planIndustry] || {
      guideTitle: "🏪 店舗情報の入力ガイド（URL自動取得の内容を直すだけでOK）",
      featuresLabel: "店舗のコンセプト・アクセス・設備や強み",
      featuresHint: "立地・アクセス・雰囲気・他店にはないこだわりなど",
      featuresPlaceholder: "【コンセプト】...\n【アクセス】...\n【こだわり・設備】...",
      featuresChips: [
        { label: "+ コンセプト", text: "【コンセプト】" },
        { label: "+ アクセス・駐車場", text: "【アクセス】" },
        { label: "+ 設備・こだわり", text: "【設備・こだわり】" }
      ],
      productsLabel: "主力商品・代表メニュー・人気サービス",
      productsHint: "動画で紹介したい代表的な商品・サービスを箇条書きでOKです",
      productsPlaceholder: "【主力商品】...\n【人気サービス】...",
      productsChips: [
        { label: "+ 主力商品", text: "【主力商品】" },
        { label: "+ 人気サービス", text: "【人気サービス】" }
      ],
      priceLabel: "価格・料金帯の目安",
      pricePlaceholder: "例: 1,200円〜 / コース5,000円〜",
      targetLabel: "想定顧客（タップで追加）",
      targetPlaceholder: "例: 地元ファミリー、観光客、ビジネス客",
      targetChips: ["地元リピーター", "観光客", "ファミリー", "ビジネス客", "カップル・夫婦"],
      seasonalLabel: "季節商品・季節の見どころ・イベント",
      seasonalPlaceholder: "例: 春フェア、夏限定、秋イベント、冬のキャンペーン"
    };
  }

  function appendChipToField(inputId, text, separator) {
    const el = document.getElementById(inputId);
    if (!el) return;
    const cur = el.value.trim();
    if (cur.includes(text)) {
      el.focus();
      return;
    }
    el.value = cur ? `${cur}${separator}${text}` : text;
    el.focus();
    el.selectionStart = el.selectionEnd = el.value.length;
  }

  function syncAnnualPlanToVideoRequestForm() {
    const selectorHost = document.getElementById("ap-monthly-request-plan-selector");
    const submitBtn = document.querySelector('#form-video-request button[type="submit"]');
    const isNeighborMode = Boolean(submitBtn && submitBtn.getAttribute("data-target-spot-name"));

    // ①-0 年間企画で登録したURLを、内部連携用の隠しURLフィールドへ自動同期（③紹介店舗モード時は上書きしない）
    if (!isNeighborMode && state.profile) {
      const hpEl = document.getElementById("req-hp-url");
      const googleEl = document.getElementById("req-google-url");
      const snsEl = document.getElementById("req-sns-url");
      if (hpEl && state.profile.official_url) hpEl.value = state.profile.official_url;
      if (googleEl && state.profile.google_maps_url) googleEl.value = state.profile.google_maps_url;
      const allSns = getProfileSnsUrls(state.profile);
      if (snsEl && allSns.length > 0) snsEl.value = allSns.join("\n");
    }

    if (!selectorHost) return;
    if (isNeighborMode) {
      selectorHost.innerHTML = "";
      return;
    }

    const plans = Array.isArray(state.planDoc?.plans) ? state.planDoc.plans : [];
    const reqMonth = Number(state.selectedRequestMonth || state.selectedMonth || (new Date().getMonth() + 1));
    const monthPlans = plans.filter((p) => Number(p.month) === reqMonth);

    if (plans.length === 0 || monthPlans.length === 0) {
      selectorHost.innerHTML = `
        <div style="background:#fffbeb;border:1.5px solid #f59e0b;border-radius:10px;padding:14px 16px;font-size:13px;color:#92400e;line-height:1.6;">
          <strong>📌 先に上の【①-0 年間48本動画企画】を作成してください</strong><br>
          年間企画が決まると、ここで <strong>制作したい月（1月〜12月）を自由に選び</strong>、その月の動画4本と必要な縦型 9:16 画像リストが自動で表示されます。
        </div>
      `;
      document.querySelectorAll(".ap-slot-guide").forEach((el) => {
        el.style.display = "none";
        el.textContent = "";
      });
      return;
    }

    let selectedItem = monthPlans.find((p) => Number(p.plan_no) === Number(state.selectedRequestPlanNo));
    if (!selectedItem) {
      selectedItem = monthPlans[0];
      state.selectedRequestPlanNo = selectedItem.plan_no;
    }

    // 選択中の企画内容を隠し #req-video-wish へ自動セット（運営側14工程スタジオ：キャラ合体・音声・テロップ・サムネ・キャプション・ハッシュタグへそのまま連携）
    const wishEl = document.getElementById("req-video-wish");
    if (wishEl && selectedItem) {
      const imgs = Array.isArray(selectedItem.images) ? selectedItem.images : [];
      wishEl.value = [
        `【年間企画 ${state.year}年${selectedItem.month}月 第${selectedItem.slot_in_month || 1}本（#${String(selectedItem.plan_no).padStart(2, "0")}）】`,
        `タイトル: ${selectedItem.title || ""}`,
        selectedItem.strategy_tag ? `戦略枠: ${selectedItem.strategy_tag}` : "",
        selectedItem.purpose ? `目的: ${selectedItem.purpose}` : "",
        selectedItem.story_40s ? `40秒構成: ${selectedItem.story_40s}` : "",
        imgs.length > 0 ? `画像1〜4(縦9:16＋キャラ合体): ${imgs.map((x, i) => `(${i + 1})${x}`).join(" / ")}` : "",
        selectedItem.narration ? `キャラ音声セリフ: ${selectedItem.narration}` : "",
        selectedItem.subtitles ? `テロップ: ${selectedItem.subtitles}` : "",
        selectedItem.caption ? `キャプション: ${selectedItem.caption}` : "",
        selectedItem.hashtags ? `ハッシュタグ: ${selectedItem.hashtags}` : "",
        state.profile?.instagram_collab_account ? `Instagram共同投稿用アカウント: ${state.profile.instagram_collab_account}` : ""
      ].filter(Boolean).join("\n");
    }

    // 下の画像1〜4スロットに、この企画で必要な画像ガイドを自動表示
    const images = Array.isArray(selectedItem?.images) ? selectedItem.images : [];
    for (let i = 1; i <= 4; i++) {
      const guideEl = document.querySelector(`.ap-slot-guide[data-guide-slot="${i}"]`);
      const commentEl = document.querySelector(`.req-image-comment[data-slot="${i}"]`);
      const desc = String(images[i - 1] || "").trim();
      if (guideEl) {
        if (desc) {
          guideEl.style.display = "block";
          guideEl.innerHTML = `<strong>📷 必要な画像：</strong>${esc(desc)}`;
        } else {
          guideEl.style.display = "none";
        }
      }
      if (commentEl && desc) {
        commentEl.placeholder = `例：${desc.slice(0, 45)}`;
      }
    }

    selectorHost.innerHTML = `
      <div style="background:#f8fafc;border:2px solid #0284c7;border-radius:10px;padding:14px 16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <div>
            <strong style="font-size:14px;color:#0c4a6e;">🎬 ${state.year}年 ${reqMonth}月分の決定済み動画（4本から画像を登録する動画を選択）</strong>
            <div style="font-size:11.5px;color:#475569;margin-top:2px;">※先取り告知（1〜2ヶ月先の企画から制作）したい場合は、右のプルダウンで何月分から作るか自由に選べます。</div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <label for="ap-request-month-select" style="font-size:12px;font-weight:800;color:#0369a1;white-space:nowrap;">📅 制作する月を選択:</label>
            <select id="ap-request-month-select" class="form-select" style="width:auto;min-width:110px;padding:6px 10px;font-weight:800;border:1.5px solid #0284c7;background:#fff;">
              ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<option value="${m}" ${m === reqMonth ? "selected" : ""}>${m}月分（4本）</option>`).join("")}
            </select>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:8px;margin-bottom:12px;">
          ${monthPlans.map((p, idx) => {
            const active = Number(p.plan_no) === Number(selectedItem.plan_no);
            const st = statusMeta(p.review_status);
            return `
              <button type="button" class="ap-select-request-plan" data-plan-no="${p.plan_no}" style="text-align:left;padding:10px 12px;border-radius:8px;border:2px solid ${active ? "#0284c7" : "#cbd5e1"};background:${active ? "#e0f2fe" : "#fff"};cursor:pointer;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;">
                  <span style="font-size:11px;font-weight:800;color:${active ? "#0369a1" : "#475569"};">${reqMonth}月・第${idx + 1}本（#${String(p.plan_no).padStart(2, "0")}）</span>
                  <span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:${st.bg};color:${st.color};">${st.icon} ${st.label}</span>
                </div>
                <div style="font-size:12.5px;font-weight:800;color:#0f172a;line-height:1.35;">${esc(p.title)}</div>
              </button>
            `;
          }).join("")}
        </div>
        <div style="background:#ffffff;border:1px solid #bae6fd;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#1e293b;line-height:1.6;">
          <div style="font-weight:800;color:#0369a1;margin-bottom:4px;">選択中（${reqMonth}月分）：${esc(selectedItem.title)}</div>
          ${selectedItem.required_materials ? `<div><strong>📷 この動画に必要な写真・素材（📱 縦型 9:16）：</strong>${esc(selectedItem.required_materials)}</div>` : ""}
          <div style="font-size:11.5px;color:#15803d;font-weight:700;margin-top:4px;">📱 下の【画像1】〜【画像4】には、スマホ縦向き（縦型 9:16・推奨 900×1600px）の写真を登録して「依頼する」を押してください。</div>
        </div>
      </div>
    `;

    document.getElementById("ap-request-month-select")?.addEventListener("change", (e) => {
      state.selectedRequestMonth = Number(e.target.value) || 1;
      state.selectedRequestPlanNo = null;
      syncAnnualPlanToVideoRequestForm();
    });
    selectorHost.querySelectorAll(".ap-select-request-plan").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedRequestPlanNo = Number(btn.getAttribute("data-plan-no"));
        syncAnnualPlanToVideoRequestForm();
      });
    });
  }

  // ============================================================================
  // 選ばれる理由AI（5つの切り口＆優先順位）ハンドラー＆UIレンダラー
  // ============================================================================
  const BECAUSE_ROLE_LABELS = {
    1: "毎月の主力動画（第1枠）・メイン看板・プロフィール固定",
    2: "季節・旬と掛け合わせる主力サブ動画（第2枠）・保存狙い",
    3: "特定ニーズ・こだわり層向け動画（第3枠）・新規開拓",
    4: "口コミ・AI検索(GEO)・よくある疑問解消動画（第4枠）",
    5: "作り手の想い・紹介/手土産・ファン化動画（第4枠ローテーション）"
  };

  function getBecauseIndustryCopy(profile) {
    const ind = String(profile?.plan_industry || "").trim();
    const other = String(profile?.plan_industry_other || "").trim();
    const map = {
      "宿泊施設": {
        headline: "大手ホテルや画一的な宿ではなく「あえてこの宿が選ばれる」5つの切り口（ビコーズ）",
        sub: "ここで決めた5つの切り口（第1〜第5優先）と強みが、そのまま年間48本のショート動画企画（遠方旅行者向け＆地元利用向け）の核として自動反映されます。",
        guide: "まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、大手ホテルや価格比較だけでは伝わらない「この宿固有の5つの切り口（客室・食事・立地・おもてなし・地元利用等）」を作成・優先順位づけしてから、年間48本企画を生成すると予約・来店につながる説得力が劇的に上がります。",
        competitorLabel: "⚔️ 比較されやすい競合・代替先:",
        frictionLabel: "🔍 宿泊検討者の不安・他宿へのモヤモヤ（冒頭フック）",
        evidenceLabel: "🛡️ この宿ならではのビコーズ（選ばれる根拠）"
      },
      "農産物直売所": {
        headline: "大手スーパーではなく「あえてこの直売所が選ばれる」5つの切り口（ビコーズ）",
        sub: "ここで決めた5つの切り口（第1〜第5優先）と強みが、そのまま年間48本のショート動画企画・キャラクター台本の核として自動反映されます。",
        guide: "まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、大手スーパーや量販店には真似できない「この直売所固有の5つの切り口（生産者の思い・朝採れの旬・商品づくり・地域の交流等）」を作成・優先順位づけしてから、年間48本企画を生成すると動画の説得力が劇的に上がります。",
        competitorLabel: "⚔️ 想定される大手競合:",
        frictionLabel: "🔍 冒頭フック（スーパー等への不満・モヤモヤ）",
        evidenceLabel: "🛡️ ビコーズ（この直売所固有の根拠）"
      },
      "飲食店": {
        headline: "大手チェーン店ではなく「あえてこのお店が選ばれる」5つの切り口（ビコーズ）",
        sub: "ここで決めた5つの切り口（第1〜第5優先）と強みが、そのまま年間48本のショート動画企画・キャラクター台本の核として自動反映されます。",
        guide: "まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、大手チェーン店には真似できない「このお店固有の5つの切り口（看板メニュー・仕込みや素材へのこだわり・居心地・店主の想い等）」を作成・優先順位づけしてから、年間48本企画を生成すると「今週末ここに行きたい！」と思わせる説得力が劇的に上がります。",
        competitorLabel: "⚔️ 想定される大手競合:",
        frictionLabel: "🔍 冒頭フック（チェーン店やお店選びのモヤモヤ）",
        evidenceLabel: "🛡️ ビコーズ（このお店固有の根拠）"
      },
      "小売店": {
        headline: "大手量販店や通販ではなく「あえてこのお店が選ばれる」5つの切り口（ビコーズ）",
        sub: "ここで決めた5つの切り口（第1〜第5優先）と強みが、そのまま年間48本のショート動画企画・キャラクター台本の核として自動反映されます。",
        guide: "まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、大手量販店やネット通販には真似できない「このお店固有の5つの切り口（店主の目利き・商品づくり・手土産ストーリー・直接相談等）」を作成・優先順位づけしてから、年間48本企画を生成すると動画の説得力が劇的に上がります。",
        competitorLabel: "⚔️ 想定される大手競合:",
        frictionLabel: "🔍 冒頭フック（量販店・通販でのモヤモヤ）",
        evidenceLabel: "🛡️ ビコーズ（このお店固有の根拠）"
      },
      "観光施設": {
        headline: "定番スポットではなく「あえてこの施設が選ばれる」5つの切り口（ビコーズ）",
        sub: "ここで決めた5つの切り口（第1〜第5優先）と強みが、そのまま年間48本のショート動画企画・キャラクター台本の核として自動反映されます。",
        guide: "まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、ありきたりなお出かけ先には真似できない「この施設固有の5つの切り口（ここだけの体験・季節の見どころ・子連れやカップルの安心等）」を作成・優先順位づけしてから、年間48本企画を生成すると保存・来場につながる説得力が劇的に上がります。",
        competitorLabel: "⚔️ 比較されやすいお出かけ候補:",
        frictionLabel: "🔍 冒頭フック（休日のお出かけ先選びの悩み）",
        evidenceLabel: "🛡️ ビコーズ（この施設固有の魅力・根拠）"
      },
      "神社仏閣": {
        headline: "参拝者や地域の人に「あえて訪れたいと思われる」5つの切り口（ビコーズ）",
        sub: "ここで決めた5つの切り口（第1〜第5優先）と魅力が、そのまま年間48本のショート動画企画・キャラクター案内の核として自動反映されます。",
        guide: "まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、歴史・ご利益・季節の行事・境内の見どころ・御朱印など「この神社仏閣固有の5つの切り口」を作成・優先順位づけしてから、年間48本企画を生成すると参拝したくなる魅力がしっかり伝わります。",
        competitorLabel: "🌿 伝えるべき独自性の視点:",
        frictionLabel: "🔍 冒頭フック（参拝者が求めている癒やし・願い）",
        evidenceLabel: "🛡️ この神社仏閣ならではの由緒・魅力（根拠）"
      }
    };
    if (map[ind]) return map[ind];
    const label = other ? `${other}の` : "";
    return {
      headline: `大手や他社ではなく「あえて${label}ここが選ばれる」5つの切り口（ビコーズ）`,
      sub: "ここで決めた5つの切り口（第1〜第5優先）と強みが、そのまま年間48本のショート動画企画・キャラクター台本の核として自動反映されます。",
      guide: `まず上の <strong>「✨ 選ばれる理由（5つの切り口）をAI自動生成」</strong> を押して、大手や他社には真似できない「自社固有の5つの切り口」を作成・優先順位づけしてから、年間48本企画を生成すると動画の説得力が劇的に上がります。`,
      competitorLabel: "⚔️ 想定される大手競合・代替先:",
      frictionLabel: "🔍 冒頭フック（顧客の不満・モヤモヤ）",
      evidenceLabel: "🛡️ ビコーズ（自社固有の根拠）"
    };
  }

  async function handleGenerateBecauseMatrix() {
    if (state.becauseGenerating || state.generating) return;
    let profile = cleanUnconfirmedProfileFields(readProfileForm());
    const badUrls = validateUrlInputs(profile);
    if (badUrls.length > 0) {
      alert(`URL形式が正しくない項目があります（https:// から入力してください）：\n・${badUrls.map((b) => b.label).join("\n・")}`);
      return;
    }

    state.becauseGenerating = true;
    state.becauseError = "";
    state.becauseMessage = "";
    state.becauseEditingIdx = null;
    state.becauseExpanded = true;
    renderUI();

    try {
      // 店舗特徴・主力商品が未入力でURLがある場合は、先に自動でURL調査を実行
      if ((!profile.features || !profile.main_products) && (profile.official_url || profile.google_maps_url || profile.sns_url || profile.store_name)) {
        state.becauseMessage = "🔍 URL・Web上から店舗の強みを調査しています…";
        renderUI();
        try {
          const step1 = await apiFetch("POST", "", { action: "lookup_urls", stage: "research", year: state.year, profile });
          const step2 = await apiFetch("POST", "", {
            action: "lookup_urls",
            stage: "synthesize",
            year: state.year,
            profile,
            research: step1?.research || {}
          });
          if (step2?.extracted) {
            profile = {
              ...profile,
              features: profile.features || step2.extracted.features || "",
              main_products: profile.main_products || step2.extracted.main_products || "",
              price_range: profile.price_range || step2.extracted.price_range || "",
              target_customers: profile.target_customers || step2.extracted.target_customers || "",
              seasonal_events: profile.seasonal_events || step2.extracted.seasonal_events || "",
              custom_sns_strategy: step2.extracted.custom_sns_strategy || profile.custom_sns_strategy || null
            };
          }
        } catch (_) {}
      }

      state.becauseMessage = "👑 大手競合には真似できない「選ばれる理由（5つの切り口）」をAIが設計中…";
      renderUI();

      const prevTitles = Array.isArray(state.profile?.because_matrix?.slots)
        ? state.profile.because_matrix.slots.map((s) => s.title).filter(Boolean)
        : [];
      const res = await apiFetch("POST", "", {
        action: "generate_because_matrix",
        year: state.year,
        profile,
        previous_titles: prevTitles
      });
      if (res?.profile) {
        state.profile = res.profile;
      } else if (res?.because_matrix) {
        state.profile = { ...(state.profile || profile), because_matrix: res.because_matrix };
      }
      state.becauseExpanded = true;
      state.becauseMessage = "✅ 5つの切り口（ビコーズ）を生成しました！内容を確認・並べ替え後、下の「✅ この切り口で決定する」を押すと折りたたまれます。";
    } catch (err) {
      state.becauseError = err?.message || "選ばれる理由（5つの切り口）の生成に失敗しました。";
      state.becauseMessage = "";
    } finally {
      state.becauseGenerating = false;
      renderUI();
    }
  }

  async function saveBecauseMatrixToServer(matrix, successMsg) {
    state.becauseSaving = true;
    state.becauseError = "";
    try {
      const profile = readProfileForm();
      const res = await apiFetch("POST", "", {
        action: "save_because_matrix",
        year: state.year,
        profile,
        because_matrix: matrix
      });
      if (res?.profile) {
        state.profile = res.profile;
      } else {
        state.profile = { ...(state.profile || profile), because_matrix: matrix };
      }
      if (successMsg) state.becauseMessage = successMsg;
    } catch (err) {
      state.becauseError = err?.message || "5つの切り口の保存に失敗しました。";
    } finally {
      state.becauseSaving = false;
      renderUI();
    }
  }

  function handleChangeBecausePriority(slotIdx, newPriorityNum) {
    const matrix = state.profile?.because_matrix;
    if (!matrix || !Array.isArray(matrix.slots)) return;
    const newP = Math.min(matrix.slots.length, Math.max(1, Number(newPriorityNum) || 1));
    const slots = matrix.slots.map((s) => ({ ...s }));
    const current = slots[slotIdx];
    if (!current || current.priority === newP) return;

    const oldP = current.priority;
    const swapTarget = slots.find((s, i) => i !== slotIdx && s.priority === newP);
    if (swapTarget) {
      swapTarget.priority = oldP;
      swapTarget.marketingRole = BECAUSE_ROLE_LABELS[oldP] || swapTarget.marketingRole;
    }
    current.priority = newP;
    current.marketingRole = BECAUSE_ROLE_LABELS[newP] || current.marketingRole;

    slots.sort((a, b) => a.priority - b.priority);
    const nextMatrix = { ...matrix, slots, updated_at: new Date().toISOString() };
    state.profile = { ...state.profile, because_matrix: nextMatrix };
    state.becauseEditingIdx = null;
    renderUI();
    saveBecauseMatrixToServer(nextMatrix, `✅ 優先順位を「第${newP}優先」に更新・保存しました（年間48本企画へ連動します）`);
  }

  function handleSaveBecauseSlotEdit(slotIdx) {
    const matrix = state.profile?.because_matrix;
    if (!matrix || !Array.isArray(matrix.slots) || !matrix.slots[slotIdx]) return;
    const slots = matrix.slots.map((s) => ({ ...s }));
    const targetSlot = slots[slotIdx];
    targetSlot.title = document.getElementById(`ap-bm-title-${slotIdx}`)?.value.trim() || targetSlot.title;
    targetSlot.friction = document.getElementById(`ap-bm-friction-${slotIdx}`)?.value.trim() || targetSlot.friction;
    targetSlot.target = document.getElementById(`ap-bm-target-${slotIdx}`)?.value.trim() || targetSlot.target;
    targetSlot.outcome = document.getElementById(`ap-bm-outcome-${slotIdx}`)?.value.trim() || targetSlot.outcome;
    targetSlot.evidence = document.getElementById(`ap-bm-evidence-${slotIdx}`)?.value.trim() || targetSlot.evidence;
    targetSlot.video_angle = document.getElementById(`ap-bm-video-angle-${slotIdx}`)?.value.trim() || "";

    const nextMatrix = { ...matrix, slots, updated_at: new Date().toISOString() };
    state.profile = { ...state.profile, because_matrix: nextMatrix };
    state.becauseEditingIdx = null;
    renderUI();
    saveBecauseMatrixToServer(nextMatrix, `✅ 第${targetSlot.priority}優先「${targetSlot.title}」の手直し内容を保存しました！`);
  }

  function renderBecauseMatrixPanel(profile) {
    const matrix = profile?.because_matrix || null;
    const slots = Array.isArray(matrix?.slots) ? matrix.slots : [];
    const hasMatrix = slots.length > 0;
    const copy = getBecauseIndustryCopy(profile);
    const indBadge = profile?.plan_industry === "その他" && profile?.plan_industry_other
      ? profile.plan_industry_other
      : (profile?.plan_industry || "");

    return `
      <div id="ap-because-matrix-panel" style="background:linear-gradient(135deg,#fffbeb,#f0fdfa);border:2px solid ${hasMatrix ? "#0d9488" : "#f59e0b"};border-radius:12px;padding:16px 18px;margin-bottom:18px;box-shadow:0 3px 10px rgba(13,148,136,0.08);">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="background:linear-gradient(135deg,#0d9488,#0284c7);color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">STEP 2｜👑 選ばれる理由AI${indBadge ? `（${esc(indBadge)}）` : ""}</span>
              <h3 style="margin:0;font-size:15.5px;font-weight:800;color:#0f172a;">${esc(copy.headline)}</h3>
            </div>
            <p style="margin:4px 0 0;font-size:12px;color:#334155;line-height:1.55;">
              ${esc(copy.sub)}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            ${hasMatrix ? `
              <button type="button" id="ap-btn-toggle-because" class="btn btn-secondary btn-sm" style="font-weight:700;">
                ${state.becauseExpanded ? "▲ 5つの切り口をたたむ" : "▼ 5つの切り口を開く（5件）"}
              </button>
            ` : ""}
            <button type="button" id="ap-btn-generate-because" class="btn btn-primary btn-sm" ${state.becauseGenerating || state.generating ? "disabled" : ""} style="background:linear-gradient(135deg,#d97706,#0d9488);border:none;font-weight:800;padding:8px 16px;font-size:13px;">
              ${state.becauseGenerating ? "⏳ 5つの切り口をAI設計中…" : (hasMatrix ? "🔄 選ばれる理由（5つの切り口）を再生成" : "✨ 選ばれる理由（5つの切り口）をAI自動生成")}
            </button>
          </div>
        </div>

        ${state.becauseMessage ? `<div style="margin-bottom:10px;background:#dcfce7;border:1px solid #86efac;color:#166534;padding:8px 12px;border-radius:8px;font-size:12px;font-weight:700;line-height:1.5;">${esc(state.becauseMessage)}</div>` : ""}
        ${state.becauseError ? `<div style="margin-bottom:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:8px 12px;border-radius:8px;font-size:12px;font-weight:700;line-height:1.5;">⚠️ ${esc(state.becauseError)}</div>` : ""}

        ${!hasMatrix ? `
          <div style="background:#ffffff;border:1.5px dashed #f59e0b;border-radius:10px;padding:12px 14px;font-size:12.5px;color:#78350f;line-height:1.6;">
            💡 <strong>おすすめ手順：</strong>${copy.guide}
          </div>
        ` : (state.becauseExpanded ? `
          ${matrix.major_competitor ? `
            <div style="background:#ffffff;border:1px solid #fde68a;border-left:4px solid #d97706;border-radius:8px;padding:9px 12px;margin-bottom:10px;font-size:12px;color:#334155;">
              <strong style="color:#b45309;">${esc(copy.competitorLabel)}</strong> ${esc(matrix.major_competitor)}
              <span style="color:#64748b;">（ここに負ける一般論ではなく、下の5つの切り口を年間48本のショート動画で発信します）</span>
            </div>
          ` : ""}

          <div style="display:flex;flex-direction:column;gap:10px;">
            ${slots.map((s, idx) => {
              const isP1 = s.priority === 1;
              const isEditing = state.becauseEditingIdx === idx;
              return `
                <div class="ap-bm-slot-card" data-because-priority="${s.priority}" style="background:#ffffff;border:${isP1 ? "2px solid #d97706" : "1px solid #cbd5e1"};border-radius:10px;padding:12px 14px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                      <span style="font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:${isP1 ? "#fef3c7" : "#f1f5f9"};color:${isP1 ? "#b45309" : "#334155"};border:1px solid ${isP1 ? "#f59e0b" : "#cbd5e1"};">
                        ${isP1 ? "★ 第1優先（メイン看板）" : `第${s.priority}優先`}
                      </span>
                      <strong style="font-size:14px;color:#0f172a;">${esc(s.title)}</strong>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <select class="ap-bm-priority-select" data-slot-idx="${idx}" style="font-size:11.5px;font-weight:700;padding:3px 6px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;cursor:pointer;">
                        ${[1, 2, 3, 4, 5].map((p) => `<option value="${p}" ${s.priority === p ? "selected" : ""}>${p === 1 ? "★第1優先（第1枠）" : `第${p}優先`}</option>`).join("")}
                      </select>
                      <button type="button" class="btn btn-secondary btn-sm ap-bm-move-up" data-slot-idx="${idx}" ${idx === 0 ? "disabled" : ""} style="padding:2px 7px;font-size:11px;">▲</button>
                      <button type="button" class="btn btn-secondary btn-sm ap-bm-move-down" data-slot-idx="${idx}" ${idx === slots.length - 1 ? "disabled" : ""} style="padding:2px 7px;font-size:11px;">▼</button>
                      <button type="button" class="btn btn-secondary btn-sm ap-bm-toggle-edit" data-slot-idx="${idx}" style="font-size:11.5px;font-weight:700;padding:3px 9px;">
                        ${isEditing ? "✕ 閉じる" : "✏️ 手直し"}
                      </button>
                    </div>
                  </div>

                  <div style="font-size:11.5px;color:#0f766e;background:#f0fdfa;border:1px solid #99f6e4;border-radius:6px;padding:5px 9px;margin-bottom:8px;font-weight:700;">
                    🎬 48本企画での役割: ${esc(s.marketingRole || BECAUSE_ROLE_LABELS[s.priority] || "")}
                  </div>

                  ${isEditing ? `
                    <div style="background:#f8fafc;border:1.5px solid #0d9488;border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;">
                      <div>
                        <label style="font-size:11.5px;font-weight:700;color:#334155;">切り口テーマ名</label>
                        <input id="ap-bm-title-${idx}" class="form-input" value="${esc(s.title)}" style="font-size:12.5px;padding:6px 8px;">
                      </div>
                      <div>
                        <label style="font-size:11.5px;font-weight:700;color:#334155;">${esc(copy.frictionLabel)}</label>
                        <textarea id="ap-bm-friction-${idx}" class="form-textarea" rows="2" style="font-size:12px;">${esc(s.friction)}</textarea>
                      </div>
                      <div>
                        <label style="font-size:11.5px;font-weight:700;color:#334155;">🎯 理想の顧客（誰に）</label>
                        <textarea id="ap-bm-target-${idx}" class="form-textarea" rows="2" style="font-size:12px;">${esc(s.target)}</textarea>
                      </div>
                      <div>
                        <label style="font-size:11.5px;font-weight:700;color:#334155;">🎁 約束できる成果</label>
                        <textarea id="ap-bm-outcome-${idx}" class="form-textarea" rows="2" style="font-size:12px;">${esc(s.outcome)}</textarea>
                      </div>
                      <div>
                        <label style="font-size:11.5px;font-weight:700;color:#334155;">${esc(copy.evidenceLabel)}</label>
                        <textarea id="ap-bm-evidence-${idx}" class="form-textarea" rows="2" style="font-size:12px;">${esc(s.evidence)}</textarea>
                      </div>
                      <div>
                        <label style="font-size:11.5px;font-weight:700;color:#6d28d9;">🎥 他店・大手との違いが一目で伝わるショート動画の企画切り口</label>
                        <textarea id="ap-bm-video-angle-${idx}" class="form-textarea" rows="2" style="font-size:12px;">${esc(s.video_angle || "")}</textarea>
                      </div>
                      <div style="display:flex;justify-content:flex-end;gap:8px;">
                        <button type="button" class="btn btn-primary btn-sm ap-bm-save-edit" data-slot-idx="${idx}" ${state.becauseSaving ? "disabled" : ""} style="background:#0d9488;border:none;font-weight:800;">
                          💾 この切り口を保存
                        </button>
                      </div>
                    </div>
                  ` : `
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:8px;font-size:12px;line-height:1.55;color:#334155;overflow-wrap:anywhere;word-break:break-word;box-sizing:border-box;">
                      <div>
                        <div><strong style="color:#475569;">${esc(copy.frictionLabel)}:</strong> ${esc(s.friction)}</div>
                        <div style="margin-top:4px;"><strong style="color:#0f766e;">🎯 誰に:</strong> ${esc(s.target)}</div>
                      </div>
                      <div>
                        <div><strong style="color:#0369a1;">🎁 約束する成果:</strong> ${esc(s.outcome)}</div>
                        <div style="margin-top:4px;"><strong style="color:#b45309;">${esc(copy.evidenceLabel)}:</strong> ${esc(s.evidence)}</div>
                      </div>
                    </div>
                    ${s.video_angle ? `
                      <div style="margin-top:8px;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:6px;padding:6px 10px;font-size:12px;color:#4c1d95;line-height:1.45;overflow-wrap:anywhere;word-break:break-word;">
                        <strong>🎥 この切り口で作る動画（大手との違いを見せる演出）:</strong> ${esc(s.video_angle)}
                      </div>
                    ` : ""}
                  `}
                </div>
              `;
            }).join("")}
          </div>
          <div style="margin-top:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;padding-top:10px;border-top:1px dashed #99f6e4;">
            <div style="font-size:12px;color:#065f46;font-weight:700;">
              ✅ 気に入らなければ「🔄 再生成」で別案を出せます。決まったら右の決定ボタンで折りたたんで次へ進んでください。
            </div>
            <button type="button" id="ap-btn-confirm-because" class="btn btn-primary btn-sm" ${state.becauseSaving ? "disabled" : ""} style="background:linear-gradient(135deg,#059669,#0d9488);border:none;font-weight:900;padding:9px 18px;font-size:13px;">
              ✅ この5つの切り口で決定する（折りたたむ）
            </button>
          </div>
        ` : `
          <div style="font-size:12.5px;color:#065f46;font-weight:700;">
            ✅ 5つの切り口（第1優先：${esc(slots[0]?.title || "")} など）が決定済みです。（変更したいときは右上の「▼ 5つの切り口を開く」を押してください）
          </div>
        `)}
      </div>
    `;
  }

  function renderUI() {
    const container =
      document.getElementById("partner-annual-plan-embedded") ||
      document.getElementById("tab-partner-annual-plan");
    if (!container) return;

    const plans = state.planDoc?.plans || [];
    const stats = computeStats(plans);
    const annualPct = stats.total > 0 ? Math.round((stats.approved / stats.total) * 100) : 0;
    const mStats = stats.byMonth[state.selectedMonth] || { total: 0, approved: 0, revision: 0, unreviewed: 0 };
    const monthPct = mStats.total > 0 ? Math.round((mStats.approved / mStats.total) * 100) : 0;
    const profile = state.profile || buildDefaultProfileFromExistingShop();

    let visiblePlans = state.viewMode === "month"
      ? plans.filter((p) => Number(p.month) === Number(state.selectedMonth))
      : plans.slice();

    if (state.statusFilter !== "all") {
      visiblePlans = visiblePlans.filter((p) => p.review_status === state.statusFilter);
    }

    const currentYear = new Date().getFullYear();
    const yearOptions = [currentYear, currentYear + 1, currentYear + 2];
    const isRetailMode = Boolean(window.GoenRetailAnnualPlan && window.GoenRetailAnnualPlan.isRetailProfile(profile));
    const retailSnsUrlList = (() => {
      const list = getProfileSnsUrls(profile);
      return list.length > 0 ? list : [""];
    })();

    container.innerHTML = `
      <!-- ヘッダー＆年度切替 -->
      <div class="card" style="margin-bottom:20px;border:2px solid #0284c7;">
        <div class="card-header" style="background:linear-gradient(135deg,#eff6ff,#e0f2fe);border-bottom:1.5px solid #bae6fd;flex-wrap:wrap;gap:12px;">
          <div>
            <div style="font-size:11.5px;font-weight:800;color:#0369a1;margin-bottom:3px;">【①-0 まず最初に】年間48本（毎月4本 × 12ヶ月）｜1本40秒・画像4枚×10秒構成</div>
            <h2 class="card-title" style="color:#0c4a6e;font-size:19px;margin:0;">年間動画企画マネージャー（48本）</h2>
            <p class="card-subtitle" style="color:#0369a1;margin:4px 0 0;">
              最初に年間48本の企画を決めてから、下の「①-1 依頼・①-2 確認・納品」で毎月4本ずつ動画制作を進めます。（※企画の確認状況と動画の納品数は別に管理されます）
            </p>
          </div>
        </div>

        <div style="padding:18px 20px;">
          ${state.error ? `<div style="background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:10px 14px;border-radius:8px;font-size:13px;font-weight:700;margin-bottom:14px;">⚠️ ${esc(state.error)}</div>` : ""}

          <!-- 年間＆月別 確認進捗 -->
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px;margin-bottom:18px;">
            <div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:10px;padding:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <strong style="font-size:13.5px;color:#0f172a;">📊 年間確認進捗（全${stats.total || 48}本）</strong>
                <span style="font-size:14px;font-weight:900;color:#16a34a;">${stats.approved} / ${stats.total || 48}本 (${annualPct}%)</span>
              </div>
              <div style="width:100%;height:9px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-bottom:8px;">
                <div style="width:${annualPct}%;height:100%;background:linear-gradient(90deg,#0284c7,#16a34a);transition:width 0.3s;"></div>
              </div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;font-weight:700;">
                <span style="color:#166534;">✔ 確認済み: ${stats.approved}</span>
                <span style="color:#92400e;">✏️ 修正希望: ${stats.revision}</span>
                <span style="color:#64748b;">○ 未確認: ${stats.unreviewed}</span>
              </div>
            </div>

            <div style="background:#f0f9ff;border:1.5px solid #7dd3fc;border-radius:10px;padding:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <strong style="font-size:13.5px;color:#0c4a6e;">📅 ${state.selectedMonth}月の確認進捗（4本）</strong>
                <span style="font-size:14px;font-weight:900;color:#0284c7;">${mStats.approved} / ${mStats.total || 4}本 (${monthPct}%)</span>
              </div>
              <div style="width:100%;height:9px;background:#bae6fd;border-radius:999px;overflow:hidden;margin-bottom:8px;">
                <div style="width:${monthPct}%;height:100%;background:#0284c7;transition:width 0.3s;"></div>
              </div>
              <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:11.5px;font-weight:700;">
                <span style="color:#166534;">✔ 確認済み: ${mStats.approved}</span>
                <span style="color:#92400e;">✏️ 修正希望: ${mStats.revision}</span>
                <span style="color:#64748b;">○ 未確認: ${mStats.unreviewed}</span>
              </div>
            </div>
          </div>

          <!-- 業種別自動出し分け：小売店・農産物直売所は専用管理ページを表示、他業種は既存画面を維持 -->
          ${isRetailMode ? window.GoenRetailAnnualPlan.renderRetailSetupSections({
            profile,
            state,
            plans,
            snsUrlList: retailSnsUrlList,
            buildQuarterGroups,
            buildOrderedMonthsFromStart
          }) : `
          <!-- URL登録＆ワンクリックAI提案パネル（細かい入力欄は任意の折りたたみへ格納） -->
          ${state.profileFormOpen ? (() => {
            const guide = getIndustryGuide(profile.plan_industry);
            const urlCheckBadge = (key) => {
              const info = state.urlChecks?.[key];
              if (!info) return "";
              return info.reachable
                ? `<span style="font-size:11px;font-weight:800;color:#166534;background:#dcfce7;border:1px solid #86efac;padding:2px 7px;border-radius:999px;">✔ 接続確認済</span>`
                : `<span style="font-size:11px;font-weight:700;color:#92400e;background:#fef3c7;border:1px solid #fcd34d;padding:2px 7px;border-radius:999px;">ℹ️ AI検索で補完</span>`;
            };
            const renderChips = (targetId, chips, sep) => chips.map((c) => {
              const label = typeof c === "string" ? `+ ${c}` : c.label;
              const val = typeof c === "string" ? c : c.text;
              return `<button type="button" class="ap-insert-chip" data-target="${targetId}" data-val="${esc(val)}" data-sep="${esc(sep)}" style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;cursor:pointer;">${esc(label)}</button>`;
            }).join("");
            return `
            <div style="background:#ffffff;border:2px solid #0284c7;border-radius:12px;padding:18px;margin-bottom:18px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="background:#0284c7;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">STEP 1</span>
                  <h3 style="margin:0;font-size:15.5px;font-weight:800;color:#0c4a6e;">🌐 自店のURL（HP・Googleマップ・SNS）を登録する</h3>
                </div>
                <span style="font-size:11.5px;font-weight:800;padding:4px 10px;border-radius:999px;background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;">
                  手入力不要・URLだけでOK
                </span>
              </div>
              <p style="margin:0 0 14px;font-size:12.5px;color:#475569;line-height:1.6;">
                まずは自店の <strong>公式ホームページ・Googleマップ・SNSのURL</strong> を入力して保存してください。そのあと下の <strong>STEP 2（選ばれる理由AI）→ STEP 3（年間48本企画）</strong> の順にボタンを押すだけで完成します。
              </p>

              <!-- URL登録・確認エリア -->
              <div style="background:#f0f9ff;border:1.5px solid #7dd3fc;border-radius:10px;padding:14px;margin-bottom:14px;">
                <div style="display:flex;flex-direction:column;gap:10px;">
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;">
                      <label class="form-label" for="ap-official-url" style="margin:0;">① 公式ホームページURL</label>
                      ${urlCheckBadge("official_url")}
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <input id="ap-official-url" type="url" class="form-input" style="flex:1;min-width:min(100%,220px);" value="${esc(profile.official_url || "")}" placeholder="https://example.com/">
                      <button type="button" id="ap-btn-check-official-url" class="btn btn-secondary btn-sm" style="font-weight:700;white-space:nowrap;">🔗 開いて確認</button>
                    </div>
                  </div>
                  <div>
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;">
                      <label class="form-label" for="ap-google-maps-url" style="margin:0;">② GoogleマップURL</label>
                      ${urlCheckBadge("google_maps_url")}
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                      <input id="ap-google-maps-url" type="url" class="form-input" style="flex:1;min-width:min(100%,220px);" value="${esc(profile.google_maps_url || "")}" placeholder="https://maps.google.com/... または https://maps.app.goo.gl/...">
                      <button type="button" id="ap-btn-check-maps-url" class="btn btn-secondary btn-sm" style="font-weight:700;white-space:nowrap;">🔗 開いて確認</button>
                    </div>
                  </div>
                  <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <label class="form-label" style="margin:0;">③ 公式SNS URL（Instagram / X / TikTok / YouTube 等・複数登録可）</label>
                        ${urlCheckBadge("sns_url")}
                      </div>
                      <button type="button" id="ap-btn-add-sns-url" class="btn btn-secondary btn-sm" style="font-size:11.5px;font-weight:800;padding:4px 10px;color:#0369a1;border:1px solid #38bdf8;background:#fff;">
                        ＋ SNS URLを追加
                      </button>
                    </div>
                    <div id="ap-sns-url-list" style="display:flex;flex-direction:column;gap:8px;">
                      ${(() => {
                        const existingSns = getProfileSnsUrls(profile);
                        const rows = existingSns.length > 0 ? existingSns : [""];
                        const placeholders = [
                          "https://www.instagram.com/your_shop/",
                          "https://x.com/your_shop",
                          "https://www.tiktok.com/@your_shop",
                          "https://www.youtube.com/@your_shop",
                          "https://www.facebook.com/your_shop",
                          "https://..."
                        ];
                        return rows.map((u, idx) => `
                          <div class="ap-sns-url-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                            <input id="ap-sns-url-${idx}" type="url" class="form-input ap-sns-url-input" style="flex:1;min-width:min(100%,220px);" value="${esc(u)}" placeholder="${placeholders[idx] || "https://..."}">
                            <button type="button" class="btn btn-secondary btn-sm ap-btn-check-sns-row" data-sns-idx="${idx}" style="font-weight:700;white-space:nowrap;">🔗 開いて確認</button>
                            ${rows.length > 1 ? `<button type="button" class="btn btn-secondary btn-sm ap-btn-remove-sns-row" data-sns-idx="${idx}" style="font-weight:700;color:#b91c1c;white-space:nowrap;">✕</button>` : ""}
                          </div>
                        `).join("");
                      })()}
                    </div>
                  </div>
                  <div style="background:#fffafb;border:1.5px solid #e1306c;border-radius:8px;padding:10px 12px;">
                    <label class="form-label" for="ap-instagram-collab-account" style="font-weight:800;color:#c13584;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                      <span>🤝 Instagram 共同投稿（コラボ投稿）用アカウント名</span>
                      <span style="font-size:11px;background:#fce7f3;color:#be185d;padding:2px 8px;border-radius:999px;font-weight:700;">Instagram URLから自動補完対応</span>
                    </label>
                    <input id="ap-instagram-collab-account" type="text" class="form-input" value="${esc(profile.instagram_collab_account || extractInstagramAccountFromUrls(getProfileSnsUrls(profile)))}" placeholder="例: @your_shop_account" style="border-color:#f472b6;">
                    <small style="font-size:11px;color:#6b778c;display:block;margin-top:4px;line-height:1.45;">
                      ※Instagramアプリで共同投稿を承認いただくと、貴店のInstagramにも紹介動画が同時掲載されます。
                    </small>
                  </div>
                </div>

                ${state.lookupMessage ? `<div style="margin-top:10px;background:#dcfce7;border:1px solid #86efac;color:#166534;padding:9px 12px;border-radius:8px;font-size:12px;font-weight:700;line-height:1.5;">${esc(state.lookupMessage)}</div>` : ""}
                ${state.lookupError ? `<div style="margin-top:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;padding:9px 12px;border-radius:8px;font-size:12px;font-weight:700;line-height:1.5;">⚠️ ${esc(state.lookupError)}</div>` : ""}

                <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:center;margin-top:14px;">
                  <button type="button" id="ap-btn-toggle-manual-details" class="btn btn-secondary btn-sm" style="font-weight:700;">
                    ${state.manualDetailsOpen ? "▲ 詳細補足欄を閉じる" : "⚙️ 店舗情報を手動で補足・確認したい場合（任意）"}
                  </button>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="ap-btn-save-profile" class="btn btn-primary btn-sm" style="background:#0284c7;border:none;font-weight:800;padding:8px 16px;">💾 STEP 1：URLを保存する</button>
                  </div>
                </div>
              </div>

              <!-- 任意の詳細補足欄（デフォルト非表示・必要なときだけ開く） -->
              ${state.manualDetailsOpen ? `
                <div style="border-top:1.5px dashed #cbd5e1;padding-top:14px;margin-top:8px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
                    <div style="font-size:13px;font-weight:800;color:#1e3a8a;">⚙️ ${esc(guide.guideTitle)}</div>
                    <button type="button" id="ap-btn-lookup-urls" class="btn btn-secondary btn-sm" ${state.lookingUpUrls ? "disabled" : ""} style="font-weight:700;">
                      ${state.lookingUpUrls ? "⏳ 調査中…" : "🔍 URLから下の欄だけ先に自動取得"}
                    </button>
                  </div>
                  <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;color:#1e40af;line-height:1.55;">
                    💡 <strong>Instagram URL対応：</strong>公開ビジネス／クリエイターアカウントはInstagram公式APIおよびWeb検索からプロフィール・最新投稿を自動取得します（非公開アカウントや補足したい強みがある場合のみ下の欄へ追記してください）。
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px;">
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">店舗名</label>
                      <input id="ap-store-name" class="form-input" value="${esc(profile.store_name)}" placeholder="例: 那須ミッドシティホテル">
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">業種分類（運営登録より自動連携）</label>
                      <div style="padding:9px 12px;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;font-weight:800;color:#0f172a;">
                        ${esc(profile.plan_industry === "その他" && profile.plan_industry_other ? `その他（${profile.plan_industry_other}）` : (profile.plan_industry || "運営設定待ち"))}
                      </div>
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">所在地</label>
                      <input id="ap-address" class="form-input" value="${esc(profile.address)}" placeholder="例: 栃木県那須塩原市...">
                    </div>
                  </div>
                  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:12px;margin-top:12px;">
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">${esc(guide.featuresLabel)}</label>
                      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">${renderChips("ap-features", guide.featuresChips, "\n")}</div>
                      <textarea id="ap-features" class="form-textarea" rows="3" placeholder="${esc(guide.featuresPlaceholder)}">${esc(profile.features)}</textarea>
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">${esc(guide.productsLabel)}</label>
                      <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px;">${renderChips("ap-main-products", guide.productsChips, "\n")}</div>
                      <textarea id="ap-main-products" class="form-textarea" rows="3" placeholder="${esc(guide.productsPlaceholder)}">${esc(profile.main_products)}</textarea>
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">${esc(guide.priceLabel)}</label>
                      <input id="ap-price-range" class="form-input" value="${esc(profile.price_range)}" placeholder="${esc(guide.pricePlaceholder)}">
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">${esc(guide.targetLabel)}</label>
                      <div style="display:flex;gap:5px;flex-wrap:wrap;margin:4px 0 6px;">${renderChips("ap-target-customers", guide.targetChips, "、")}</div>
                      <input id="ap-target-customers" class="form-input" value="${esc(profile.target_customers)}" placeholder="${esc(guide.targetPlaceholder)}">
                    </div>
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label">${esc(guide.seasonalLabel)}</label>
                      <textarea id="ap-seasonal-events" class="form-textarea" rows="2" placeholder="${esc(guide.seasonalPlaceholder)}">${esc(profile.seasonal_events)}</textarea>
                    </div>
                  </div>
                </div>
              ` : ""}
            </div>
          `;
          })() : ``}

          ${renderBecauseMatrixPanel(profile)}

          <!-- STEP 3：スタート月を選んで 12本（3ヶ月分）× 4回に分けてショート動画企画をAI自動生成する実行パネル -->
          <div style="background:linear-gradient(135deg,#eff6ff,#e0f2fe);border:2px solid #0284c7;border-radius:12px;padding:16px;margin-bottom:18px;box-sizing:border-box;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
              <div style="flex:1;min-width:min(100%,240px);">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                  <span style="background:#1d4ed8;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">STEP 3</span>
                  <strong style="font-size:15px;color:#0c4a6e;">🎬 動画企画をAI自動生成する（12本 × 4回 ＝ 年間48本）</strong>
                </div>
                <div style="font-size:12px;color:#334155;line-height:1.55;">
                  ${Array.isArray(profile?.because_matrix?.slots) && profile.because_matrix.slots.length > 0
                    ? "✅ STEP 2の「選ばれる理由（5つの切り口）」がセット済みです！スタート月を選んで、3ヶ月分（12本）ずつ作成できます。"
                    : "※ スタート月を選んで3ヶ月分（12本）ずつ4回に分けて作成します（1回約20〜30秒）。他月と重複せず年間48本が完成します。"}
                </div>
              </div>
              <div style="background:#fff;border:1.5px solid #0284c7;border-radius:10px;padding:8px 12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <label for="ap-start-month-select" style="font-size:12px;font-weight:800;color:#0c4a6e;white-space:nowrap;">🗓️ スタート月：</label>
                <select id="ap-start-month-select" ${state.generating ? "disabled" : ""} style="font-size:13px;font-weight:800;padding:5px 10px;border-radius:8px;border:1px solid #94a3b8;background:#f8fafc;color:#0f172a;cursor:pointer;">
                  ${Array.from({ length: 12 }, (_, idx) => {
                    const m = idx + 1;
                    return `<option value="${m}" ${Number(state.startMonth) === m ? "selected" : ""}>${m}月スタート</option>`;
                  }).join("")}
                </select>
              </div>
            </div>
            ${state.generating ? `
              <div style="padding:12px 14px;background:#1d4ed8;color:#fff;border-radius:10px;font-size:13px;font-weight:800;text-align:center;margin-bottom:12px;">
                ⏳ ${esc(state.generatingProgress || "AIが12本企画を作成中…")}
              </div>
            ` : ""}
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:10px;">
              ${buildQuarterGroups(state.startMonth).map((item) => {
                const count = plans.filter((p) => item.months.includes(Number(p.month))).length;
                const isDone = count >= 12;
                return `
                  <div style="background:#fff;border:1.5px solid ${isDone ? "#22c55e" : "#bae6fd"};border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                      <strong style="font-size:13.5px;color:#0f172a;">${item.title}</strong>
                      <span style="font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;background:${isDone ? "#dcfce7" : "#f1f5f9"};color:${isDone ? "#166534" : "#475569"};">${count}/12本</span>
                    </div>
                    <div style="font-size:11px;color:#64748b;">季節テーマ：${item.season}（各月4本）</div>
                    <button type="button" class="btn btn-primary btn-sm ap-btn-generate-quarter" data-quarter="${item.q}" ${state.generating || state.lookingUpUrls || state.becauseGenerating ? "disabled" : ""} style="width:100%;background:${isDone ? "#0f766e" : "linear-gradient(135deg,#0284c7,#1d4ed8)"};border:none;font-weight:800;padding:9px 10px;font-size:12.5px;">
                      ${isDone ? `🔄 ${item.title}の未確認を再提案` : `✨ ${item.title}（12本）を作成`}
                    </button>
                  </div>
                `;
              }).join("")}
            </div>
          </div>
          `}

          ${state.loading ? `
            <div style="text-align:center;padding:40px 20px;color:#64748b;font-weight:700;">⏳ 年間動画企画を読み込んでいます…</div>
          ` : plans.length === 0 ? `
            <div style="text-align:center;padding:36px 20px;background:#f8fafc;border:2px dashed #cbd5e1;border-radius:12px;">
              <div style="font-size:40px;margin-bottom:10px;">🗓️</div>
              <h3 style="margin:0 0 8px;font-size:17px;color:#0f172a;">年間48本動画企画はまだ生成されていません</h3>
              <p style="margin:0 0 16px;font-size:13px;color:#64748b;line-height:1.6;">
                上の店舗情報を入力して <strong>「✨ 年間48本企画をAI自動生成」</strong> を押すと、1月〜12月（毎月4本・40秒構成）の具体的な動画企画を自動で作成します。
              </p>
            </div>
          ` : `
            <!-- 表示切替＆ステータスフィルタ -->
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm ${state.viewMode === "month" ? "btn-primary" : "btn-secondary"}" id="ap-mode-month" style="font-weight:800;">
                  📅 月別表示（4本ずつ）
                </button>
                <button type="button" class="btn btn-sm ${state.viewMode === "all" ? "btn-primary" : "btn-secondary"}" id="ap-mode-all" style="font-weight:800;">
                  📋 年間48本一覧（全件）
                </button>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <span style="font-size:12px;color:#64748b;font-weight:700;">状態:</span>
                ${[
                  ["all", "すべて"],
                  ["unreviewed", "未確認"],
                  ["approved", "確認済み"],
                  ["revision_requested", "修正希望"]
                ].map(([val, label]) => `
                  <button type="button" class="btn btn-sm ap-status-filter ${state.statusFilter === val ? "btn-primary" : "btn-secondary"}" data-filter="${val}" style="font-size:11.5px;padding:5px 10px;">
                    ${label}
                  </button>
                `).join("")}
              </div>
            </div>

            <!-- スタート月から12ヶ月分の月別ナビ＆進捗チップ -->
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:6px;margin-bottom:18px;">
              ${buildOrderedMonthsFromStart(state.startMonth).map((m) => {
                const ms = stats.byMonth[m] || { total: 0, approved: 0, revision: 0 };
                const active = state.viewMode === "month" && Number(state.selectedMonth) === m;
                const done = ms.total > 0 && ms.approved === ms.total;
                return `
                  <button type="button" class="ap-month-chip" data-month="${m}" style="padding:8px 4px;border-radius:8px;border:1.5px solid ${active ? "#0284c7" : done ? "#86efac" : "#cbd5e1"};background:${active ? "#0284c7" : done ? "#f0fdf4" : "#fff"};color:${active ? "#fff" : "#0f172a"};cursor:pointer;text-align:center;">
                    <div style="font-size:13px;font-weight:800;">${m}月</div>
                    <div style="font-size:10.5px;font-weight:700;opacity:${active ? "0.95" : "0.75"};">${ms.approved}/${ms.total}済${ms.revision > 0 ? ` ✏️${ms.revision}` : ""}</div>
                  </button>
                `;
              }).join("")}
            </div>

            <!-- 企画カードグリッド -->
            ${visiblePlans.length === 0 ? `
              <div style="text-align:center;padding:30px;background:#f8fafc;border-radius:10px;color:#64748b;font-size:13px;">
                該当する条件の企画はありません。
              </div>
            ` : `
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:14px;">
                ${visiblePlans.map(renderPlanCard).join("")}
              </div>
            `}
          `}
        </div>
      </div>
    `;

    // イベントバインド
    document.getElementById("ap-year-select")?.addEventListener("change", (e) => {
      state.year = Number(e.target.value);
      loadAnnualPlan();
    });
    document.getElementById("ap-btn-toggle-profile")?.addEventListener("click", () => {
      state.profileFormOpen = !state.profileFormOpen;
      renderUI();
    });
    document.getElementById("ap-btn-toggle-manual-details")?.addEventListener("click", () => {
      state.profile = readProfileForm();
      state.manualDetailsOpen = !state.manualDetailsOpen;
      renderUI();
    });
    document.getElementById("ap-btn-lookup-urls")?.addEventListener("click", handleLookupUrls);
    document.getElementById("ap-btn-check-official-url")?.addEventListener("click", () => openConfirmUrl("ap-official-url", "公式ホームページURL"));
    document.getElementById("ap-btn-check-maps-url")?.addEventListener("click", () => openConfirmUrl("ap-google-maps-url", "GoogleマップURL"));
    const collabInputEl = document.getElementById("ap-instagram-collab-account");
    if (collabInputEl) {
      collabInputEl.addEventListener("input", () => {
        collabInputEl.dataset.autoFilled = "0";
      });
    }
    function syncInstagramAccountFromInputs(sourceEl = null) {
      const collabEl = document.getElementById("ap-instagram-collab-account");
      if (!collabEl) return;
      const canOverwrite = !collabEl.value.trim() || collabEl.dataset.autoFilled === "1";
      if (!canOverwrite) return;
      const candidates = sourceEl && sourceEl.value
        ? [sourceEl.value]
        : Array.from(document.querySelectorAll(".ap-sns-url-input")).map((el) => el.value);
      const detected = extractInstagramAccountFromUrls(candidates);
      if (detected) {
        collabEl.value = detected;
        collabEl.dataset.autoFilled = "1";
      }
    }
    function bindInstagramAutoFill(inp) {
      if (!inp) return;
      const handler = () => syncInstagramAccountFromInputs(inp);
      inp.addEventListener("input", handler);
      inp.addEventListener("change", handler);
      inp.addEventListener("blur", handler);
      inp.addEventListener("paste", () => setTimeout(handler, 0));
    }
    container.querySelectorAll(".ap-sns-url-input").forEach((inp) => bindInstagramAutoFill(inp));
    container.querySelectorAll(".ap-btn-check-sns-row").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = btn.getAttribute("data-sns-idx");
        openConfirmUrl(`ap-sns-url-${idx}`, `公式SNS URL（${Number(idx) + 1}件目）`);
      });
    });
    container.querySelectorAll(".ap-btn-remove-sns-row").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-sns-idx"));
        const cur = readProfileForm();
        const inputs = Array.from(document.querySelectorAll(".ap-sns-url-input")).map((el) => el.value.trim());
        inputs.splice(idx, 1);
        cur.sns_urls = inputs.filter(Boolean);
        cur.sns_url = cur.sns_urls[0] || "";
        state.profile = cur;
        renderUI();
      });
    });
    document.getElementById("ap-btn-add-sns-url")?.addEventListener("click", () => {
      const inputs = Array.from(document.querySelectorAll(".ap-sns-url-input"));
      if (inputs.length >= 6) {
        alert("公式SNS URLは最大6件まで登録できます。");
        return;
      }
      const listEl = document.getElementById("ap-sns-url-list");
      if (!listEl) return;
      const idx = inputs.length;
      const placeholders = [
        "https://www.instagram.com/your_shop/",
        "https://x.com/your_shop",
        "https://www.tiktok.com/@your_shop",
        "https://www.youtube.com/@your_shop",
        "https://www.facebook.com/your_shop",
        "https://..."
      ];
      const row = document.createElement("div");
      row.className = "ap-sns-url-row";
      row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;align-items:center;";
      row.innerHTML = `
        <input id="ap-sns-url-${idx}" type="url" class="form-input ap-sns-url-input" style="flex:1;min-width:min(100%,220px);" value="" placeholder="${placeholders[idx] || "https://..."}">
        <button type="button" class="btn btn-secondary btn-sm ap-btn-check-sns-row" data-sns-idx="${idx}" style="font-weight:700;white-space:nowrap;">🔗 開いて確認</button>
        <button type="button" class="btn btn-secondary btn-sm ap-btn-remove-sns-row" data-sns-idx="${idx}" style="font-weight:700;color:#b91c1c;white-space:nowrap;">✕</button>
      `;
      listEl.appendChild(row);
      bindInstagramAutoFill(row.querySelector(".ap-sns-url-input"));
      row.querySelector(".ap-btn-check-sns-row")?.addEventListener("click", () => {
        openConfirmUrl(`ap-sns-url-${idx}`, `公式SNS URL（${idx + 1}件目）`);
      });
      row.querySelector(".ap-btn-remove-sns-row")?.addEventListener("click", () => {
        row.remove();
      });
      document.getElementById(`ap-sns-url-${idx}`)?.focus();
    });
    container.querySelectorAll(".ap-insert-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        appendChipToField(
          btn.getAttribute("data-target"),
          btn.getAttribute("data-val") || "",
          btn.getAttribute("data-sep") || "\n"
        );
      });
    });
    document.getElementById("ap-btn-save-profile")?.addEventListener("click", handleSaveProfile);
    if (isRetailMode && window.GoenRetailAnnualPlan) {
      window.GoenRetailAnnualPlan.bindRetailSetupEvents(container, {
        state,
        readProfileForm,
        renderUI,
        handleSaveProfile
      });
    }
    document.getElementById("ap-start-month-select")?.addEventListener("change", (e) => {
      const m = Number(e.target.value);
      if (Number.isInteger(m) && m >= 1 && m <= 12) {
        state.startMonth = m;
        state.userChangedStartMonth = true;
        if (state.profile) state.profile = { ...state.profile, start_month: m };
        renderUI();
      }
    });
    document.getElementById("ap-btn-generate")?.addEventListener("click", () => handleGenerateAnnualPlan(false, 0));
    container.querySelectorAll(".ap-btn-generate-quarter").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = Number(btn.getAttribute("data-quarter") || 0);
        if (q >= 1 && q <= 4) handleGenerateAnnualPlan(false, q, 0);
      });
    });
    container.querySelectorAll(".ap-btn-generate-month").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.getAttribute("data-month") || 0);
        if (m >= 1 && m <= 12) handleGenerateAnnualPlan(false, 0, m);
      });
    });
    document.getElementById("ap-btn-generate-because")?.addEventListener("click", handleGenerateBecauseMatrix);
    document.getElementById("ap-btn-toggle-because")?.addEventListener("click", () => {
      state.becauseExpanded = !state.becauseExpanded;
      renderUI();
    });
    document.getElementById("ap-btn-confirm-because")?.addEventListener("click", () => {
      const matrix = state.profile?.because_matrix;
      if (!matrix || !Array.isArray(matrix.slots)) return;
      const nextMatrix = { ...matrix, confirmed: true, updated_at: new Date().toISOString() };
      state.profile = { ...state.profile, because_matrix: nextMatrix };
      state.becauseExpanded = false;
      state.becauseEditingIdx = null;
      renderUI();
      saveBecauseMatrixToServer(nextMatrix, "✅ 5つの切り口を決定・保存しました！下のSTEP 3から動画台本を作成できます。");
    });
    container.querySelectorAll(".ap-bm-priority-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        handleChangeBecausePriority(Number(sel.getAttribute("data-slot-idx")), Number(sel.value));
      });
    });
    container.querySelectorAll(".ap-bm-move-up").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-slot-idx"));
        const curP = state.profile?.because_matrix?.slots?.[idx]?.priority || (idx + 1);
        handleChangeBecausePriority(idx, curP - 1);
      });
    });
    container.querySelectorAll(".ap-bm-move-down").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-slot-idx"));
        const curP = state.profile?.because_matrix?.slots?.[idx]?.priority || (idx + 1);
        handleChangeBecausePriority(idx, curP + 1);
      });
    });
    container.querySelectorAll(".ap-bm-toggle-edit").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-slot-idx"));
        state.becauseEditingIdx = (state.becauseEditingIdx === idx) ? null : idx;
        renderUI();
      });
    });
    container.querySelectorAll(".ap-bm-save-edit").forEach((btn) => {
      btn.addEventListener("click", () => {
        handleSaveBecauseSlotEdit(Number(btn.getAttribute("data-slot-idx")));
      });
    });
    document.getElementById("ap-mode-month")?.addEventListener("click", () => {
      state.viewMode = "month";
      renderUI();
    });
    document.getElementById("ap-mode-all")?.addEventListener("click", () => {
      state.viewMode = "all";
      renderUI();
    });
    container.querySelectorAll(".ap-status-filter").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.statusFilter = btn.getAttribute("data-filter") || "all";
        renderUI();
      });
    });
    container.querySelectorAll(".ap-month-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.userChangedMonth = true;
        state.selectedMonth = Number(btn.getAttribute("data-month") || 1);
        state.viewMode = "month";
        renderUI();
      });
    });
    container.querySelectorAll(".ap-open-detail").forEach((btn) => {
      btn.addEventListener("click", () => {
        renderDetailModal(Number(btn.getAttribute("data-plan-no")), false);
      });
    });
    container.querySelectorAll(".ap-quick-approve").forEach((btn) => {
      btn.addEventListener("click", () => {
        handleQuickStatus(Number(btn.getAttribute("data-plan-no")), "approved");
      });
    });
    syncAnnualPlanToVideoRequestForm();
  }

  function bindRequestImageAspectCheck() {
    const grid = document.getElementById("req-images-grid");
    if (!grid || grid.dataset.apAspectBound === "true") return;
    grid.dataset.apAspectBound = "true";
    grid.addEventListener("change", (ev) => {
      const input = ev.target.closest(".req-image-file");
      if (!input) return;
      const slot = input.getAttribute("data-slot");
      const noteEl = grid.querySelector(`.ap-slot-aspect-note[data-aspect-slot="${slot}"]`);
      if (!noteEl) return;
      const file = input.files?.[0];
      if (!file) {
        noteEl.style.display = "none";
        noteEl.textContent = "";
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        URL.revokeObjectURL(url);
        noteEl.style.display = "block";
        if (h > w) {
          noteEl.style.color = "#15803d";
          noteEl.textContent = `✅ 縦型画像OK（${w}×${h}px）`;
        } else {
          noteEl.style.color = "#b45309";
          noteEl.textContent = `⚠️ 横長または正方形（${w}×${h}px）です。ショート動画はスマホ縦向き（9:16）の写真を推奨します。`;
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        noteEl.style.display = "none";
      };
      img.src = url;
    });
  }

  window.renderPartnerAnnualPlanTab = function renderPartnerAnnualPlanTab() {
    bindRequestImageAspectCheck();
    loadAnnualPlan();
  };
})();
