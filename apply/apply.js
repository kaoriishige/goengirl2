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

  // パスワード自動生成（オーナーの入力負担ゼロ化）
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  const password = `goen-${randomSuffix}`;
  const magicToken = `tok_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;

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
      magicToken: magicToken,
      startDate: startDate,
      paymentInitMethod: quote.paymentInitLabel,
      paymentVideoMethod: quote.paymentVideoLabel,
      paymentMethod: paymentSummary,
      contractDate: new Date().toISOString().split("T")[0],
      firstPaymentAmount: quote.firstPaymentAmount,
      monthlyRunningAmount: quote.monthlyRunningTotal,
      annualTotalAmount: quote.grandTotal,
      isPaid: false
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

  // 3.1 クラウド（Firestore）へ即時保存（運営側管理画面へリアルタイム送信）
  try {
    const db = (window.GoenFirebase && window.GoenFirebase.db) ||
               (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);
    if (db) {
      db.collection("shared_applications").doc(newShopId).set({
        ...newShopData,
        applicationId: newShopId,
        quoteSummary: quote,
        submittedAt: new Date().toISOString(),
        status: "新規申込（未入金）"
      }, { merge: true }).then(() => {
        console.log("☁️ [ApplyCloudSync] 本申し込みデータをクラウド保存完了:", newShopId);
      }).catch(err => {
        console.warn("本申し込みクラウド同期エラー:", err);
      });
    }
  } catch (_) {}

  // 4. 自動ログインセッションをセット（直後に管理画面へそのまま入れる）
  try {
    sessionStorage.setItem(SESSION_AUTH_KEY, JSON.stringify({
      shopId: newShopId,
      shopName: shopName,
      email: email,
      magicToken: magicToken,
      loginAt: new Date().toISOString()
    }));
  } catch (e) {}

  // 5. 完了モーダルの表示＆即時決済・請求書発行アクションの描画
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

    // 即時アクションエリアの構築
    const actionBox = document.getElementById("success-instant-action-box");
    if (actionBox) {
      const videoCard = quote.videoPlan === "monthly" && quote.paymentVideo === "credit_card";
      const otherCard = quote.paymentInit === "credit_card" ||
        (quote.videoPlan !== "monthly" && quote.paymentVideo === "credit_card");
      const isInvoice = quote.paymentInit === "invoice" || quote.paymentVideo === "invoice";

      let actionHtml = "";
      if (videoCard) {
        actionHtml += `
          <div style="background:#eef2ff;border:2px solid #6366f1;border-radius:10px;padding:16px;margin-bottom:12px;">
            <strong>動画制作サービスのカード決済</strong>
            <p>月額11,000円（税込）の継続契約をStripeで申し込みます。初期費用や投稿代行費はこの決済に含まれません。</p>
            <p><strong>カード決済について</strong><br>お支払いはStripe（ストライプ）の決済画面で行います。カード番号やセキュリティコードは暗号化された通信でStripeに直接送られ、当サービスでは受け取らず、保存もしません。お支払いの際に、カード会社による本人確認が求められる場合があります。<br>お支払いのお問い合わせ（ティーズデリー運営事務局）：<a href="mailto:goengirl.ipc@gmail.com">goengirl.ipc@gmail.com</a></p>
            <button type="button" class="btn btn-primary" id="video-stripe-checkout">月額11,000円のカード決済へ</button>
            <p id="video-stripe-status" role="status"></p>
          </div>`;
      }
      if (otherCard) actionHtml += "<p>初期費用・年額契約のカード決済は、運営からのご案内をお待ちください。</p>";

      if (isInvoice) {
        actionHtml += `
          <div style="background: #fffbeb; border: 2px solid #f59e0b; border-radius: 10px; padding: 16px; margin-bottom: 12px; text-align: center;">
            <div style="font-weight: 800; color: #92400e; font-size: 15px; margin-bottom: 6px;">
              📄 適格請求書（インボイス）の即時発行
            </div>
            <p style="font-size: 12.5px; color: #b45309; margin: 0 0 12px; line-height: 1.5;">
              お振込用のインボイス制度対応・適格請求書（振込先銀行口座・登録番号印字）を今すぐダウンロード・印刷できます。<br>
              お振込期日：本お申込み日より7日以内
            </p>
            <button type="button" class="btn" onclick="openInvoiceModal('${newShopId}')" style="background: #d97706; color: #fff; font-weight: 800; font-size: 14px; padding: 10px 22px; border: none; border-radius: 6px; cursor: pointer;">
              📄 適格請求書（インボイスPDF）を表示・印刷する ↗
            </button>
          </div>
        `;
      }

      actionBox.innerHTML = actionHtml;
      if (videoCard) {
        const attempt = crypto.randomUUID();
        const button = document.getElementById("video-stripe-checkout");
        button.onclick = () => startVideoCheckout(newShopId, attempt, button);
      }
    }

    const btnGoto = document.getElementById("btn-goto-partner-portal");
    if (btnGoto) {
      btnGoto.href = `../partner/?shopId=${newShopId}&token=${magicToken}`;
    }

    modal.style.display = "flex";
  }
}

async function startVideoCheckout(applicationId, attempt, button) {
  const status = document.getElementById("video-stripe-status");
  button.disabled = true;
  status.textContent = "Stripeの決済画面を開いています…";
  try {
    const response = await fetch("/.netlify/functions/video-production-checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ applicationId, attempt }),
    });
    const data = await response.json();
    if (!response.ok || !data.url?.startsWith("https://checkout.stripe.com/"))
      throw new Error(data.error || "決済画面を開けませんでした。");
    window.location.assign(data.url);
  } catch (error) {
    status.textContent = error.message;
    button.disabled = false;
  }
}
window.addEventListener("pageshow", () => {
  const button = document.getElementById("video-stripe-checkout");
  if (button) button.disabled = false;
});

/**
 * 適格請求書（インボイス）モーダルを開いてプレビュー描画
 */
function openInvoiceModal(shopId) {
  let partnerDb = {};
  try {
    partnerDb = JSON.parse(localStorage.getItem(PARTNER_STORAGE_KEY) || "{}");
  } catch (_) {}

  const shop = partnerDb[shopId];
  if (!shop) return;

  const quote = calculateFormalQuote();
  const todayStr = new Date().toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });
  const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric' });

  // 10%税込から税抜小計と税額を逆算
  const taxRate = 0.10;
  const grandTotal = (quote.paymentInit === "invoice" ? quote.initialTotal + quote.postData.monthly : 0) +
    (quote.paymentVideo === "invoice" ? quote.videoData.annualTotal : 0);
  const subtotal = Math.round(grandTotal / (1 + taxRate));
  const taxAmount = grandTotal - subtotal;

  const container = document.getElementById("invoice-sheet-container");
  if (!container) return;

  container.innerHTML = `
    <div style="font-family: 'Noto Sans JP', sans-serif; color: #111; line-height: 1.5; font-size: 13px;">
      
      <!-- ヘッダー情報 -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px;">
        <div style="width: 55%;">
          <div style="font-size: 18px; font-weight: 800; border-bottom: 2px solid #111; padding-bottom: 4px; margin-bottom: 8px;">
            ${escapeHtml(shop.info.companyName)} 御中
          </div>
          <div style="font-size: 12px; color: #444;">導入店舗：${escapeHtml(shop.info.name)}</div>
          <div style="font-size: 12px; color: #444;">ご担当：${escapeHtml(shop.info.contactName)} 様</div>
          <div style="font-size: 12px; color: #444;">設置先：${escapeHtml(shop.info.address)}</div>
        </div>

        <div style="width: 42%; text-align: right; font-size: 12px; line-height: 1.4;">
          <div style="font-weight: 700; margin-bottom: 2px;">請求書番号：INV-${shopId}-${Date.now().toString(36).toUpperCase()}</div>
          <div>発行日：${todayStr}</div>
          <div style="color: #b01b4c; font-weight: 800; margin-top: 4px;">お振込期日：${dueDate}</div>
          <div style="margin-top: 8px; font-weight: 800; font-size: 13px;">ティーズデリー</div>
          <div>代表者：菊地 孝史</div>
          <div>〒329-3153 栃木県那須塩原市大原間西1-13-13</div>
          <div>TEL: 090-1056-8611 ｜ Email: goengirl.ipc@gmail.com</div>
          <div style="background: #f1f5f9; padding: 4px 8px; border-radius: 4px; display: inline-block; margin-top: 4px; font-size: 11px; font-weight: 700;">
            適格請求書発行事業者登録番号：T1810793617195
          </div>
        </div>
      </div>

      <!-- 請求金額サマリー -->
      <div style="background: #f8fafc; border: 2px solid #0f172a; border-radius: 6px; padding: 12px 18px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 15px; font-weight: 800;">ご請求金額（税込）</span>
        <span style="font-size: 24px; font-weight: 900; color: #0052cc;">${formatYen(grandTotal)}</span>
      </div>

      <!-- 明細テーブル -->
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px;">
        <thead>
          <tr style="background: #f1f5f9; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1;">
            <th style="padding: 8px; text-align: left;">項目名・品目</th>
            <th style="padding: 8px; text-align: center; width: 60px;">数量</th>
            <th style="padding: 8px; text-align: right; width: 90px;">税抜単価</th>
            <th style="padding: 8px; text-align: right; width: 90px;">税抜金額</th>
            <th style="padding: 8px; text-align: center; width: 60px;">税率</th>
          </tr>
        </thead>
        <tbody>
          ${quote.paymentInit === "invoice" ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 8px;"><strong>${escapeHtml(quote.panelData.name)}</strong>（製造・着手費用）</td>
            <td style="padding: 8px; text-align: center;">1 式</td>
            <td style="padding: 8px; text-align: right;">${formatYen(Math.round(quote.panelData.price / 1.1))}</td>
            <td style="padding: 8px; text-align: right;">${formatYen(Math.round(quote.panelData.price / 1.1))}</td>
            <td style="padding: 8px; text-align: center;">10%</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 8px;"><strong>指定導入グッズ一式</strong>（アクキー100個 ＋ ご縁印100枚）</td>
            <td style="padding: 8px; text-align: center;">1 式</td>
            <td style="padding: 8px; text-align: right;">${formatYen(Math.round(quote.goodsTotalCost / 1.1))}</td>
            <td style="padding: 8px; text-align: right;">${formatYen(Math.round(quote.goodsTotalCost / 1.1))}</td>
            <td style="padding: 8px; text-align: center;">10%</td>
          </tr>
          ` : ""}
          ${quote.paymentVideo === "invoice" ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 8px;"><strong>${escapeHtml(quote.videoData.name)}</strong>（初月または年間一括）</td>
            <td style="padding: 8px; text-align: center;">1 式</td>
            <td style="padding: 8px; text-align: right;">${formatYen(Math.round((quote.videoPlan === "annual" ? quote.videoData.annualTotal : quote.videoData.monthlyCost) / 1.1))}</td>
            <td style="padding: 8px; text-align: right;">${formatYen(Math.round((quote.videoPlan === "annual" ? quote.videoData.annualTotal : quote.videoData.monthlyCost) / 1.1))}</td>
            <td style="padding: 8px; text-align: center;">10%</td>
          </tr>
          ` : ""}
          ${quote.paymentInit === "invoice" && quote.postData.setup > 0 ? `
            <tr style="border-bottom: 1px solid #e2e8f0;">
              <td style="padding: 8px;">投稿代行 初期アカウント連携料金</td>
              <td style="padding: 8px; text-align: center;">1 式</td>
              <td style="padding: 8px; text-align: right;">${formatYen(Math.round(quote.postData.setup / 1.1))}</td>
              <td style="padding: 8px; text-align: right;">${formatYen(Math.round(quote.postData.setup / 1.1))}</td>
              <td style="padding: 8px; text-align: center;">10%</td>
            </tr>
          ` : ''}
          ${quote.paymentInit === "invoice" && quote.postData.monthly > 0 ? `
            <tr>
              <td style="padding: 8px;">投稿代行 初月分</td>
              <td style="text-align: center;">1 式</td>
              <td style="text-align: right;">${formatYen(Math.round(quote.postData.monthly / 1.1))}</td>
              <td style="text-align: right;">${formatYen(Math.round(quote.postData.monthly / 1.1))}</td>
              <td style="text-align: center;">10%</td>
            </tr>
          ` : ""}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="3" style="padding: 8px; text-align: right; font-weight: 700;">小計（税抜）：</td>
            <td style="padding: 8px; text-align: right; font-weight: 700;">${formatYen(subtotal)}</td>
            <td></td>
          </tr>
          <tr>
            <td colspan="3" style="padding: 8px; text-align: right; font-weight: 700;">消費税額（10%対象）：</td>
            <td style="padding: 8px; text-align: right; font-weight: 700;">${formatYen(taxAmount)}</td>
            <td></td>
          </tr>
          <tr style="border-top: 2px solid #0f172a; background: #fafafa;">
            <td colspan="3" style="padding: 8px; text-align: right; font-weight: 800; font-size: 14px;">合計金額（税込）：</td>
            <td style="padding: 8px; text-align: right; font-weight: 900; font-size: 15px; color: #0052cc;">${formatYen(grandTotal)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>

      <!-- お振込先情報 -->
      <div style="background: #fff; border: 1.5px solid #0052cc; border-radius: 6px; padding: 14px 18px;">
        <div style="font-weight: 800; color: #0052cc; font-size: 13px; margin-bottom: 6px;">🏦 お振込先口座情報</div>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; font-size: 12px;">
          <div>金融機関：<strong>足利銀行（0129）</strong></div>
          <div>支店名：<strong>黒磯支店（150）</strong></div>
          <div>預金種目：<strong>普通預金</strong></div>
          <div>口座番号：<strong>１２３４５６７</strong></div>
          <div style="grid-column: 1 / -1;">口座名義：<strong>カ）ティーズデリー</strong></div>
        </div>
        <div style="font-size: 11px; color: #64748b; margin-top: 6px;">
          ※恐れ入りますが、お振込手数料は貴社にてご負担いただきますようお願い申し上げます。<br>
          ※お振込名義人様の前に店舗ID「${shopId}」をお付けいただくと、入金確認がよりスムーズに行われます。
        </div>
      </div>

    </div>
  `;

  const invoiceModal = document.getElementById("modal-invoice-preview");
  if (invoiceModal) invoiceModal.style.display = "flex";
}
window.openInvoiceModal = openInvoiceModal;

// 初期化
document.addEventListener("DOMContentLoaded", () => {
  const checkout = new URLSearchParams(location.search).get("video_checkout");
  if (checkout === "returned" || checkout === "cancelled") {
    const notice = document.createElement("p");
    notice.setAttribute("role", "status");
    notice.textContent = checkout === "returned"
      ? "Stripeの決済画面から戻りました。決済結果はStripeからのメールでご確認ください。"
      : "カード決済は中断されました。再開する場合は、ブラウザで申込完了画面に戻ってください。";
    document.getElementById("form-formal-apply")?.before(notice);
  }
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

