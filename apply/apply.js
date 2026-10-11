/**
 * ご縁ガール 通常導入企業用 本申し込みシステム スクリプト
 * 契約書（全17ページ）および別紙「通常導入企業申込内容確認書」完全準拠
 */

const PARTNER_STORAGE_KEY = "goen_girl_partner_db";
const SESSION_AUTH_KEY = "goen_girl_partner_session";

// 料金マスタ（税込表記）
const PRICING = {
  panel: {
    life: { name: "等身大パネル (1枚)", price: 165000 },
    sd: { name: "SDパネル 高さ50cm (1枚)", price: 121000 },
    existing: { name: "既設正規パネル利用 (例外)", price: 0 }
  },
  goods: {
    ak_small: { name: "アクキー小(100個)", cost: 40000, retail: 70000 },
    ak_large: { name: "アクキー大(100個)", cost: 50000, retail: 80000 },
    in_washi: { name: "ご縁印和紙(100枚)", cost: 20000, retail: 50000 },
    in_skeleton: { name: "ご縁印スケルトン(100枚)", cost: 25000, retail: 60000 }
  },
  video: {
    monthly: {
      name: "初年度動画料金 (月額前払い)",
      monthlyCost: 11000,
      annualTotal: 132000,
      label: "¥11,000 / 月"
    },
    annual: {
      name: "初年度動画料金 (年間一括前払い)",
      monthlyCost: 0,
      annualTotal: 110000,
      label: "¥110,000 (一括)"
    }
  },
  postOption: {
    none: { name: "投稿代行なし", setup: 0, monthly: 0, label: "¥0 / 月" },
    "1media": { name: "1媒体投稿代行 (月4投稿)", setup: 11000, monthly: 5500, label: "¥5,500 / 月" },
    "2media": { name: "2媒体投稿代行 (月8投稿)", setup: 11000, monthly: 8800, label: "¥8,800 / 月" },
    "4media": { name: "4媒体フル投稿代行 (月16投稿)", setup: 11000, monthly: 16500, label: "¥16,500 / 月" }
  }
};

function formatYen(num) {
  return "¥" + Number(num).toLocaleString();
}

/**
 * リアルタイム課金見積計算
 */
function calculateFormalQuote() {
  // 1. パネル
  const panelType = document.querySelector('input[name="panel_type"]:checked')?.value || "life";
  const panelData = PRICING.panel[panelType] || PRICING.panel.life;

  // 2. 指定導入グッズ
  const akSelect = document.getElementById("app-goods-ak")?.value || "small";
  const inSelect = document.getElementById("app-goods-in")?.value || "washi";

  const akData = akSelect === "large" ? PRICING.goods.ak_large : PRICING.goods.ak_small;
  const inData = inSelect === "skeleton" ? PRICING.goods.in_skeleton : PRICING.goods.in_washi;

  const goodsTotalCost = akData.cost + inData.cost;
  const goodsTotalRetail = akData.retail + inData.retail;

  // グッズ小計表示の更新
  const goodsCalcResult = document.getElementById("goods-calc-result-text");
  if (goodsCalcResult) {
    goodsCalcResult.innerHTML = `指定導入グッズ小計：<strong>${formatYen(goodsTotalCost)}</strong> (税込) ［完売時の店頭想定売上: ${formatYen(goodsTotalRetail)}］`;
  }

  // 3. 動画プラン
  const videoPlan = document.querySelector('input[name="video_plan"]:checked')?.value || "monthly";
  const videoData = PRICING.video[videoPlan] || PRICING.video.monthly;

  // 4. 投稿代行オプション
  const postOptionKey = document.getElementById("app-post-option")?.value || "none";
  const postData = PRICING.postOption[postOptionKey] || PRICING.postOption.none;

  // 初期導入費用 合計（パネル ＋ 指定グッズ ＋ 投稿代行初期連携）
  const initialTotal = panelData.price + goodsTotalCost + postData.setup;

  // 毎月の月額お支払い（2ヶ月目以降の継続費用）
  const monthlyRunningTotal = (videoPlan === "monthly" ? videoData.monthlyCost : 0) + postData.monthly;

  // 初回お支払い額（初期導入費用 ＋ 初月/年間動画費 ＋ 初月投稿代行）
  const firstPaymentAmount = initialTotal + (videoPlan === "annual" ? videoData.annualTotal : videoData.monthlyCost) + (postData.monthly > 0 ? postData.monthly : 0);

  // 初年度概算総額（初年度12ヶ月の全合計）
  const grandTotal = initialTotal + videoData.annualTotal + (postData.monthly * 12);

  // --- 見積サマリーDOMの更新 ---
  const elPanelName = document.getElementById("summary-panel-name");
  const elPanelPrice = document.getElementById("summary-panel-price");
  if (elPanelName) elPanelName.textContent = panelData.name;
  if (elPanelPrice) elPanelPrice.textContent = formatYen(panelData.price);

  const elGoodsName = document.getElementById("summary-goods-name");
  const elGoodsPrice = document.getElementById("summary-goods-price");
  if (elGoodsName) elGoodsName.textContent = `指定導入グッズ (${akSelect === "large" ? "アクキー大" : "アクキー小"}＋${inSelect === "skeleton" ? "スケルトンご縁印" : "ご縁印"})`;
  if (elGoodsPrice) elGoodsPrice.textContent = formatYen(goodsTotalCost);

  const elInitOptionName = document.getElementById("summary-init-option-name");
  const elInitOptionPrice = document.getElementById("summary-init-option-price");
  if (elInitOptionName) elInitOptionName.textContent = postData.setup > 0 ? "投稿代行 初期アカウント連携" : "初期アカウント連携料金";
  if (elInitOptionPrice) elInitOptionPrice.textContent = formatYen(postData.setup);

  const elInitialTotal = document.getElementById("summary-initial-total");
  if (elInitialTotal) elInitialTotal.textContent = formatYen(initialTotal);

  const elVideoPlanName = document.getElementById("summary-video-plan-name");
  const elVideoPlanPrice = document.getElementById("summary-video-plan-price");
  if (elVideoPlanName) elVideoPlanName.textContent = videoData.name;
  if (elVideoPlanPrice) elVideoPlanPrice.textContent = videoData.label;

  const elPostOptionName = document.getElementById("summary-post-option-name");
  const elPostOptionPrice = document.getElementById("summary-post-option-price");
  if (elPostOptionName) elPostOptionName.textContent = postData.name;
  if (elPostOptionPrice) elPostOptionPrice.textContent = postData.label;

  const elMonthlyTotal = document.getElementById("summary-monthly-total");
  if (elMonthlyTotal) elMonthlyTotal.textContent = formatYen(monthlyRunningTotal) + " / 月";

  const elGrandTotal = document.getElementById("summary-grand-total");
  if (elGrandTotal) elGrandTotal.textContent = formatYen(grandTotal);

  const elMobileGrand = document.getElementById("mobile-bar-grand-total");
  if (elMobileGrand) elMobileGrand.textContent = formatYen(grandTotal);

  const elTimingNote = document.getElementById("summary-payment-timing-note");
  if (elTimingNote) {
    elTimingNote.textContent = `※ 初回お支払い（初期導入費＋${videoPlan === "annual" ? "年間一括分" : "初月分"}）：${formatYen(firstPaymentAmount)}（税込）`;
  }

  // --- 決済方法の動画プラン連動表示制御 ---
  const monthlyCont = document.getElementById("payment-video-monthly-container");
  const annualCont = document.getElementById("payment-video-annual-container");
  const videoHint = document.getElementById("payment-video-hint");
  if (videoPlan === "monthly") {
    if (monthlyCont) monthlyCont.style.display = "grid";
    if (annualCont) annualCont.style.display = "none";
    if (videoHint) videoHint.innerHTML = "※ 毎月継続の「月額前払いプラン」のため、決済方法は<strong>「クレジットカード（毎月自動）」</strong>または<strong>「口座引き落とし（口座振替）」</strong>となります。";
  } else {
    if (monthlyCont) monthlyCont.style.display = "none";
    if (annualCont) annualCont.style.display = "grid";
    if (videoHint) videoHint.innerHTML = "※ 一括払いの「初年度年間一括前払いプラン」のため、決済方法は<strong>「クレジットカード（一括）」</strong>または<strong>「請求書払い（銀行振込）」</strong>となります。";
  }

  // 選択された決済方法ラベルの取得
  const paymentInit = document.querySelector('input[name="payment_init"]:checked')?.value || "credit_card";
  const paymentInitLabel = paymentInit === "credit_card" ? "クレジットカード決済" : "請求書払い（銀行振込）";

  let paymentVideo = "credit_card";
  let paymentVideoLabel = "クレジットカード（毎月自動）";
  if (videoPlan === "monthly") {
    paymentVideo = document.querySelector('input[name="payment_video_monthly"]:checked')?.value || "credit_card";
    paymentVideoLabel = paymentVideo === "credit_card" ? "クレジットカード（毎月自動）" : "口座引き落とし（口座振替）";
  } else {
    paymentVideo = document.querySelector('input[name="payment_video_annual"]:checked')?.value || "credit_card";
    paymentVideoLabel = paymentVideo === "credit_card" ? "クレジットカード（一括決済）" : "請求書払い（銀行振込）";
  }

  const elSumInitPay = document.getElementById("summary-payment-init-label");
  if (elSumInitPay) elSumInitPay.textContent = paymentInitLabel;

  const elSumVideoPay = document.getElementById("summary-payment-video-label");
  if (elSumVideoPay) elSumVideoPay.textContent = paymentVideoLabel;

  return {
    panelData,
    goodsTotalCost,
    initialTotal,
    videoPlan,
    videoData,
    postData,
    monthlyRunningTotal,
    firstPaymentAmount,
    grandTotal,
    paymentInit,
    paymentInitLabel,
    paymentVideo,
    paymentVideoLabel
  };
}

/**
 * キャラクター選択イベント
 */
function handleCharSelect(charKey) {
  const costumeInput = document.getElementById("app-costume-setting");
  if (!costumeInput) return;

  const placeholders = {
    CHAR_MILK: "例: ホテルフロント制服コラボ、カフェエプロン姿、駅前案内係 など",
    CHAR_TSUTSUJI: "例: 寺院特別参拝装束、観光名所ガイド袴、和菓子店前掛け など",
    CHAR_CHIKA: "例: 伝統の法被コラボ、割烹・居酒屋白衣、地元グルメ法被 など"
  };

  costumeInput.placeholder = placeholders[charKey] || "例: 店舗制服コラボ衣装、施設専用装束 など";
}

/**
 * 業種選択で「その他」が選ばれたときの入力欄表示切り替え
 */
function handleIndustryChange(val) {
  const container = document.getElementById("app-industry-other-container");
  const otherInput = document.getElementById("app-industry-other");
  if (!container || !otherInput) return;
  if (val === "その他") {
    container.style.display = "block";
    otherInput.required = true;
    otherInput.focus();
  } else {
    container.style.display = "none";
    otherInput.required = false;
    otherInput.value = "";
  }
}
window.handleIndustryChange = handleIndustryChange;

/**
 * 店舗ID自動採番（C001, C002, ... の次の番号）
 */
function generateNextShopId(existingDb) {
  let maxNum = 3;
  if (existingDb) {
    Object.keys(existingDb).forEach(id => {
      const match = id.match(/^C(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    });
  }
  const nextNum = maxNum + 1;
  return "C" + String(nextNum).padStart(3, "0");
}

/**
 * 本申し込みフォーム送信処理
 */
function handleFormalApplySubmit(event) {
  event.preventDefault();

  // 1. 同意チェックボックスの検証（STEP 4 の全8項目 ＋ 契約同意）
  const checkBoxes = document.querySelectorAll(".contract-chk");
  for (const chk of checkBoxes) {
    if (!chk.checked) {
      alert("『お申込み前の重要事項 ＆ 契約確認』の全項目をご確認の上、すべてチェックしてください。");
      chk.focus();
      return;
    }
  }

  const consentTerms = document.getElementById("consent-official-terms");
  if (consentTerms && !consentTerms.checked) {
    alert("サービス契約書およびプライバシーポリシーへの同意チェックが必要です。");
    consentTerms.focus();
    return;
  }

  // 2. フォーム値の収集
  const form = event.target;
  const company = document.getElementById("app-company")?.value.trim() || "";
  const representative = document.getElementById("app-representative")?.value.trim() || "";
  const contactName = document.getElementById("app-contact-name")?.value.trim() || "";
  const email = document.getElementById("app-email")?.value.trim() || "";
  const phone = document.getElementById("app-phone")?.value.trim() || "";
  const shopName = document.getElementById("app-shop-name")?.value.trim() || company;
  
  // 業種（「その他」が選ばれている場合は自由入力欄の値を反映）
  const industrySelect = document.getElementById("app-industry")?.value || "";
  const industryOther = document.getElementById("app-industry-other")?.value.trim() || "";
  const industry = industrySelect === "その他" 
    ? (industryOther ? `その他（${industryOther}）` : "その他") 
    : (industrySelect || "一般小売・観光施設");

  // 申し込み日（カレンダー入力）
  const applyDate = document.getElementById("app-apply-date")?.value || new Date().toISOString().split("T")[0];
  const startDate = applyDate; // 後方互換性用
  const address = document.getElementById("app-address")?.value.trim() || "";
  const costumeSetting = document.getElementById("app-costume-setting")?.value.trim() || "通常導入企業 公式ライセンス設置";

  // ログイン用パスワードの検証
  const password = document.getElementById("app-password")?.value.trim() || "";
  const passwordConfirm = document.getElementById("app-password-confirm")?.value.trim() || "";

  if (password.length < 8) {
    alert("提携店舗管理画面用のパスワードは半角英数字8文字以上で設定してください。");
    document.getElementById("app-password")?.focus();
    return;
  }

  if (password !== passwordConfirm) {
    alert("パスワード（確認用）が一致しません。もう一度ご確認ください。");
    document.getElementById("app-password-confirm")?.focus();
    return;
  }

  // キャラクター名取得
  const charChoice = document.getElementById("app-character-choice")?.value || document.querySelector('input[name="character_choice"]:checked')?.value || "CHAR_MILK";
  const charNames = {
    CHAR_MILK: "狩野みるく",
    CHAR_TSUTSUJI: "那須乃つつじ",
    CHAR_CHIKA: "大俵ちか"
  };
  const character = charNames[charChoice] || "狩野みるく";

  // 計算値の取得
  const quote = calculateFormalQuote();

  const paymentSummary = `初期費用: ${quote.paymentInitLabel} / 動画制作: ${quote.paymentVideoLabel}`;

  // 3. 店舗DBへの保存
  let partnerDb = {};
  try {
    const raw = localStorage.getItem(PARTNER_STORAGE_KEY);
    if (raw) partnerDb = JSON.parse(raw);
  } catch (e) {
    console.warn("Could not parse partner DB:", e);
  }

  const newShopId = generateNextShopId(partnerDb);

  const newShopData = {
    info: {
      id: newShopId,
      name: shopName,
      companyName: company,
      representative: representative,
      contactName: contactName,
      industry: industry,
      phone: phone,
      email: email,
      address: address,
      character: character,
      characterImg: charChoice === "CHAR_TSUTSUJI" ? "../assets/nasuno-tsutsuji.png" : (charChoice === "CHAR_CHIKA" ? "../assets/otawara-chika.png" : "../assets/karino-milk.png"),
      costume: costumeSetting,
      plan: `初年度定期動画(月4本) + ${quote.panelData.name}`,
      status: "契約中",
      password: password,
      startDate: startDate,
      paymentInitMethod: quote.paymentInitLabel,
      paymentVideoMethod: quote.paymentVideoLabel,
      paymentMethod: paymentSummary,
      contractDate: new Date().toISOString().split("T")[0],
      firstPaymentAmount: quote.firstPaymentAmount,
      monthlyRunningAmount: quote.monthlyRunningTotal,
      annualTotalAmount: quote.grandTotal
    },
    deliveries: [
      {
        id: "DELIV_INIT_01",
        type: "self",
        title: `【公式提携記念】${shopName} 様のご縁ガール導入ショート動画`,
        caption: `${shopName} 様へ「ご縁ガール」の公式等身大パネル・導入グッズが設置されました！✨\n守護ガール「${character}」とともに地域の魅力を全国へ発信してまいります。\n\n📍${address}\n☎ ${phone}`,
        hashtags: `#ご縁ガール #${character} #${company} #地域創生 #聖地巡礼`,
        videoSrc: "../assets/karino-milk-sample-web.mp4",
        deliveryDate: new Date().toISOString().split("T")[0],
        posted: false
      }
    ],
    inquiries: [],
    reservations: []
  };

  partnerDb[newShopId] = newShopData;

  try {
    localStorage.setItem(PARTNER_STORAGE_KEY, JSON.stringify(partnerDb));
  } catch (e) {
    console.error("Failed to save to partner DB:", e);
  }

  // 4. 自動ログインセッションをセット（直後に管理画面へそのまま入れる）
  try {
    sessionStorage.setItem(SESSION_AUTH_KEY, JSON.stringify({
      shopId: newShopId,
      shopName: shopName,
      email: email,
      loginAt: new Date().toISOString()
    }));
  } catch (e) {}

  // 5. 完了モーダルの表示
  const modal = document.getElementById("modal-apply-success");
  if (modal) {
    const elId = document.getElementById("success-shop-id");
    if (elId) elId.textContent = newShopId;

    const elName = document.getElementById("success-shop-name");
    if (elName) elName.textContent = shopName;

    const elEmail = document.getElementById("success-login-email");
    if (elEmail) elEmail.textContent = email;

    const elPw = document.getElementById("success-initial-pw");
    if (elPw) elPw.textContent = password;

    const elPayDesc = document.getElementById("success-payment-desc");
    if (elPayDesc) {
      elPayDesc.innerHTML = `
        <div style="margin-bottom: 4px;">・初期費用決済（パネル・グッズ）：<strong>${quote.paymentInitLabel}</strong></div>
        <div style="margin-bottom: 4px;">・動画制作決済（月4本）：<strong>${quote.paymentVideoLabel}</strong></div>
        <div style="margin-bottom: 4px;">・初回ご請求額：<strong style="color: #b01b4c; font-size: 15px;">${formatYen(quote.firstPaymentAmount)}</strong>（初期導入費＋${quote.videoPlan === "annual" ? "年間一括分" : "初月分"}）</div>
        <div>・翌月以降月額：<strong>${formatYen(quote.monthlyRunningTotal)} / 月</strong></div>
      `;
    }

    const btnGoto = document.getElementById("btn-goto-partner-portal");
    if (btnGoto) {
      btnGoto.href = `../partner/?shopId=${newShopId}`;
    }

    modal.style.display = "flex";
  }
}

// 初期化
document.addEventListener("DOMContentLoaded", () => {
  // 申し込み日の初期値を本日の日付に設定
  const applyDateEl = document.getElementById("app-apply-date");
  if (applyDateEl && !applyDateEl.value) {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, "0");
    const dd = String(today.getDate()).padStart(2, "0");
    applyDateEl.value = `${yyyy}-${mm}-${dd}`;
  }

  // 初回見積もり計算
  calculateFormalQuote();

  // ラジオボタンやセレクトボックスの変更リスナー
  document.querySelectorAll('input[type="radio"]').forEach(radio => {
    radio.addEventListener("change", calculateFormalQuote);
  });

  const akSelect = document.getElementById("app-goods-ak");
  if (akSelect) akSelect.addEventListener("change", calculateFormalQuote);

  const inSelect = document.getElementById("app-goods-in");
  if (inSelect) inSelect.addEventListener("change", calculateFormalQuote);

  const postSelect = document.getElementById("app-post-option");
  if (postSelect) postSelect.addEventListener("change", calculateFormalQuote);

  const form = document.getElementById("form-formal-apply");
  if (form) {
    form.addEventListener("submit", handleFormalApplySubmit);
  }
});


/**
 * 1自治体1キャラクター原則に基づく自動選択・切り替え
 */
const CHAR_MAP = {
  CHAR_MILK: { name: "狩野みるく（那須塩原市）", thumb: "../assets/karino-milk.png", desc: "那須塩原市: ホテル・カフェ・駅前・元気な笑顔" },
  CHAR_TSUTSUJI: { name: "那須乃つつじ（那須町）", thumb: "../assets/nasuno-tsutsuji.png", desc: "那須町: 寺社仏閣・観光名所・清楚な和装" },
  CHAR_CHIKA: { name: "大俵ちか（大田原市）", thumb: "../assets/otawara-chika.png", desc: "大田原市: 伝統・お祭り・食・勇ましい法被" }
};

function updateAutoCharFromSelect(val) {
  const meta = CHAR_MAP[val] || CHAR_MAP.CHAR_MILK;
  const thumbEl = document.getElementById("char-auto-thumb");
  const nameEl = document.getElementById("char-auto-name");
  const descEl = document.getElementById("char-auto-desc");
  const hiddenEl = document.getElementById("app-character-choice");

  if (thumbEl) thumbEl.src = meta.thumb;
  if (nameEl) nameEl.textContent = meta.name;
  if (descEl) descEl.textContent = meta.desc;
  if (hiddenEl) hiddenEl.value = val;
}
window.updateAutoCharFromSelect = updateAutoCharFromSelect;

// 住所入力時に自動判別
document.addEventListener("DOMContentLoaded", () => {
  const addrInput = document.getElementById("app-address");
  const selectOverride = document.getElementById("app-region-override");
  if (addrInput && selectOverride) {
    addrInput.addEventListener("input", () => {
      const val = addrInput.value;
      if (val.includes("那須町")) {
        selectOverride.value = "CHAR_TSUTSUJI";
        updateAutoCharFromSelect("CHAR_TSUTSUJI");
      } else if (val.includes("大田原")) {
        selectOverride.value = "CHAR_CHIKA";
        updateAutoCharFromSelect("CHAR_CHIKA");
      } else if (val.includes("那須塩原") || val.includes("塩原") || val.includes("西那須野")) {
        selectOverride.value = "CHAR_MILK";
        updateAutoCharFromSelect("CHAR_MILK");
      }
    });
  }

  // LPの簡易見積もりシミュレーターからのURLクエリ引き継ぎ
  try {
    const params = new URLSearchParams(window.location.search);
    const panelParam = params.get("panel");
    if (panelParam && (panelParam === "life" || panelParam === "sd")) {
      const radio = document.querySelector(`input[name="panel_type"][value="${panelParam}"]`);
      if (radio) radio.checked = true;
    }
    const akParam = params.get("ak");
    if (akParam && (akParam === "small" || akParam === "large")) {
      const akEl = document.getElementById("app-goods-ak");
      if (akEl) akEl.value = akParam;
    }
    const inParam = params.get("in");
    if (inParam && (inParam === "washi" || inParam === "skeleton")) {
      const inEl = document.getElementById("app-goods-in");
      if (inEl) inEl.value = inParam;
    }
    const videoParam = params.get("video");
    if (videoParam && (videoParam === "monthly" || videoParam === "annual")) {
      const vRadio = document.querySelector(`input[name="video_plan"][value="${videoParam}"]`);
      if (vRadio) vRadio.checked = true;
    }
    const postParam = params.get("post");
    if (postParam) {
      const postEl = document.getElementById("app-post-option");
      if (postEl) postEl.value = postParam;
    }
    // 見積再計算
    calculateFormalQuote();
  } catch (err) {
    console.warn("URL params parse warning:", err);
  }
});

