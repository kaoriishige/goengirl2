/**
 * ご縁ガール 通常導入企業用 本申し込みシステム スクリプト
 * 契約書（全17ページ）・別紙「通常導入企業申込内容確認書」完全準拠
 */

const PARTNER_STORAGE_KEY = "goen_girl_partner_db";
const SESSION_AUTH_KEY = "goen_girl_partner_session";

// 料金マスタ（税込）
const PRICING = {
  panel: {
    full: 165000,
    sd: 121000,
    none: 0
  },
  keyholder: {
    small: 44000,
    large: 55000
  },
  seal: {
    washi: 22000,
    skeleton: 27500
  },
  video: {
    monthly: { initial: 11000, monthly: 11000, annualTotal: 132000, label: "月額前払い（11,000円/月）" },
    annual: { initial: 110000, monthly: 0, annualTotal: 110000, label: "初年度年間一括（110,000円）" }
  },
  sns: {
    none: { setup: 0, monthly: 0, label: "希望しない（0円）" },
    "1sns": { setup: 11000, monthly: 5500, label: "1媒体（月額 5,500円）" },
    "2sns": { setup: 11000, monthly: 8800, label: "2媒体（月額 8,800円）" },
    "4sns": { setup: 11000, monthly: 16500, label: "4媒体フル運用（月額 16,500円）" }
  }
};

function formatYen(num) {
  return "¥" + Number(num).toLocaleString();
}

// リアルタイム課金計算
function calculateCosts() {
  const panelType = document.querySelector('input[name="panelType"]:checked')?.value || "full";
  const keyType = document.querySelector('input[name="keyholderType"]:checked')?.value || "small";
  const sealType = document.querySelector('input[name="sealType"]:checked')?.value || "washi";
  const videoPlan = document.querySelector('input[name="videoPlan"]:checked')?.value || "monthly";
  const snsPlan = document.querySelector('input[name="snsPlan"]:checked')?.value || "none";

  const panelCost = PRICING.panel[panelType] || 0;
  const goodsCost = (PRICING.keyholder[keyType] || 0) + (PRICING.seal[sealType] || 0);
  const snsSetup = PRICING.sns[snsPlan]?.setup || 0;
  const initialSetupTotal = panelCost + goodsCost + snsSetup;

  const videoMeta = PRICING.video[videoPlan];
  const snsMeta = PRICING.sns[snsPlan];

  // 運用月額（2ヶ月目以降の継続月額）
  const monthlyRunning = (videoPlan === "monthly" ? videoMeta.monthly : 0) + snsMeta.monthly;

  // 初回決済額（初期費用 ＋ 初月/年間動画費 ＋ 初月投稿代行）
  const firstPayment = initialSetupTotal + videoMeta.initial + (snsMeta.monthly > 0 ? snsMeta.monthly : 0);

  // 初年度総額
  const annualTotal = initialSetupTotal + videoMeta.annualTotal + (snsMeta.monthly * 12);

  // DOM反映
  document.getElementById("sum-panel").textContent = formatYen(panelCost);
  document.getElementById("sum-goods").textContent = formatYen(goodsCost);
  document.getElementById("sum-initial-total").textContent = formatYen(initialSetupTotal);

  document.getElementById("sum-video-plan").textContent = videoMeta.label;
  document.getElementById("sum-video-cost").textContent = videoPlan === "monthly" ? "¥11,000/月" : "¥110,000 一括";

  document.getElementById("sum-sns-plan").textContent = snsMeta.label;
  document.getElementById("sum-sns-cost").textContent = formatYen(snsMeta.monthly) + "/月";
  document.getElementById("sum-monthly-total").textContent = formatYen(monthlyRunning) + "/月";

  document.getElementById("sum-first-payment").textContent = formatYen(firstPayment);
  document.getElementById("sum-annual-total").textContent = formatYen(annualTotal);

  return {
    panelCost,
    goodsCost,
    initialSetupTotal,
    videoMeta,
    snsMeta,
    monthlyRunning,
    firstPayment,
    annualTotal
  };
}

// 店舗IDの自動採番（C001, C002, ... から空いている次の番号を生成）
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

// 初期パスワード生成（英字小文字+数字 6文字）
function generateTempPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let pwd = "goen";
  for (let i = 0; i < 4; i++) {
    pwd += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pwd;
}

// フォーム送信処理
function handleFormSubmit(event) {
  event.preventDefault();

  // 1. 同意チェックボックスの確認（8項目全て必須）
  const agreementCheckboxes = document.querySelectorAll('.agreement-checklist input[type="checkbox"]');
  let allAgreed = true;
  agreementCheckboxes.forEach(cb => {
    if (!cb.checked) allAgreed = false;
  });

  if (!allAgreed) {
    alert("契約内容・特約事項の確認チェックボックス（8項目）をすべてご確認・同意の上チェックしてください。");
    return;
  }

  // 2. フォーム値の収集
  const form = event.target;
  const companyName = form.companyName ? form.companyName.value.trim() : (form.company ? form.company.value.trim() : "");
  const branchName = form.branchName ? form.branchName.value.trim() : (form.shop_name ? form.shop_name.value.trim() : "");
  const representative = form.representative.value.trim();
  const address = form.address.value.trim();
  const phone = form.phone.value.trim();
  const email = form.email.value.trim();
  const industry = form.industry.value;
  const paymentMethod = form.paymentMethod ? form.paymentMethod.value : "credit_card";
  const character = form.characterSelect ? form.characterSelect.value : (form.character ? form.character.value : "狩野みるく");
  const notes = form.notes ? form.notes.value.trim() : "";

  // ログイン用パスワードの検証
  const password = form.password ? form.password.value.trim() : "";
  const passwordConfirm = form.password_confirm ? form.password_confirm.value.trim() : "";

  if (password.length < 8) {
    alert("提携店舗管理画面用のパスワードは半角英数字8文字以上で設定してください。");
    const pwdInput = document.getElementById("app-password");
    if (pwdInput) pwdInput.focus();
    return;
  }

  if (password !== passwordConfirm) {
    alert("確認用パスワードが一致しません。もう一度ご確認ください。");
    const pwdConfirmInput = document.getElementById("app-password-confirm");
    if (pwdConfirmInput) pwdConfirmInput.focus();
    return;
  }

  const costs = calculateCosts();
  const shopName = branchName || companyName;

  // 3. パートナーDBへ保存
  let partnerDb = {};
  try {
    const raw = localStorage.getItem(PARTNER_STORAGE_KEY);
    if (raw) partnerDb = JSON.parse(raw);
  } catch (e) {
    console.warn("Could not read partner DB:", e);
  }

  const newShopId = generateNextShopId(partnerDb);
  const registeredPassword = password;

  const newShopData = {
    info: {
      id: newShopId,
      name: shopName,
      companyName: companyName,
      branchName: branchName,
      representative: representative,
      industry: industry || "一般小売・観光施設",
      phone: phone,
      email: email,
      address: address,
      character: character,
      characterImg: "../assets/karino-milk.png",
      costume: "通常導入企業 公式ライセンス設置",
      plan: `初年度定期動画 + ${costs.snsMeta.monthly > 0 ? "投稿代行 (" + costs.snsMeta.label + ")" : "標準納品"}`,
      status: "契約中",
      password: registeredPassword,
      paymentMethod: paymentMethod === "credit_card" ? "クレジットカード決済（Stripe継続課金）" : "銀行口座自動引落（Web口振）",
      contractDate: new Date().toISOString().split("T")[0],
      firstPaymentAmount: costs.firstPayment,
      monthlyRunningAmount: costs.monthlyRunning,
      annualTotalAmount: costs.annualTotal,
      notes: notes
    },
    deliveries: [
      {
        id: "DELIV_INIT_01",
        type: "self",
        title: `【公式提携記念】${shopName} 様のご縁ガール導入ショート動画`,
        caption: `${shopName} 様へ「ご縁ガール」の公式等身大パネル・導入グッズが設置されました！\n守護ガール「${character}」とともに地域の魅力を全国へ発信してまいります。`,
        hashtags: `#ご縁ガール #${character} #${companyName} #地域創生`,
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

  // 4. 自動ログインセッションをセット
  try {
    sessionStorage.setItem(SESSION_AUTH_KEY, JSON.stringify({
      shopId: newShopId,
      shopName: shopName,
      email: email,
      loginAt: new Date().toISOString()
    }));
  } catch (e) {}

  // 5. 完了モーダル表示
  const modalSuccess = document.getElementById("modal-apply-success");
  if (modalSuccess) {
    const sId = document.getElementById("success-shop-id");
    if (sId) sId.textContent = newShopId;
    const sName = document.getElementById("success-shop-name");
    if (sName) sName.textContent = shopName;
    const sEmail = document.getElementById("success-login-email");
    if (sEmail) sEmail.textContent = email;
    const sPw = document.getElementById("success-initial-pw");
    if (sPw) sPw.textContent = registeredPassword;
    const sDesc = document.getElementById("success-payment-desc");
    if (sDesc) {
      sDesc.innerHTML = `
        <div>・決済方法: <strong>${newShopData.info.paymentMethod}</strong></div>
        <div>・初回ご請求額: <strong>${formatYen(costs.firstPayment)}</strong>（初期導入費＋初月分）</div>
        <div>・月額ランニング: <strong>${formatYen(costs.monthlyRunning)} / 月</strong>（翌月以降）</div>
      `;
    }
    const btnGoto = document.getElementById("btn-goto-partner-portal");
    if (btnGoto) {
      btnGoto.href = `../partner/?shopId=${newShopId}`;
    }
    modalSuccess.style.display = "flex";
  } else {
    // フォールバック
    const modalFallback = document.getElementById("complete-modal");
    if (modalFallback) {
      const elName = document.getElementById("modal-shop-name");
      if (elName) elName.textContent = shopName;
      const elId = document.getElementById("modal-shop-id");
      if (elId) elId.textContent = newShopId;
      const pwdEl = document.getElementById("modal-temp-pwd");
      if (pwdEl) pwdEl.textContent = registeredPassword;
      const elFirst = document.getElementById("modal-first-payment");
      if (elFirst) elFirst.textContent = formatYen(costs.firstPayment);
      const elMethod = document.getElementById("modal-payment-method");
      if (elMethod) {
        elMethod.textContent = paymentMethod === "credit_card" ? "クレジットカード自動継続決済" : "銀行口座引き落とし（Web口振）";
      }
      modalFallback.style.display = "flex";
      const btnPortal = document.getElementById("btn-goto-portal");
      if (btnPortal) {
        btnPortal.onclick = function() {
          window.location.href = `../partner/?shopId=${newShopId}`;
        };
      }
    }
  }
}

// 初期化
document.addEventListener("DOMContentLoaded", () => {
  // ラジオボタン変更監視
  const radios = document.querySelectorAll('input[type="radio"]');
  radios.forEach(r => {
    r.addEventListener("change", calculateCosts);
  });

  // 初回計算
  calculateCosts();

  // フォーム送信
  const form = document.getElementById("application-form");
  if (form) {
    form.addEventListener("submit", handleFormSubmit);
  }
});
