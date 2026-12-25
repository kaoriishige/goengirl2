/**
 * ご縁ガール 管理ページ：無料（紹介店） vs 有料（設置店）機能差別化＆有料ロックガード
 * (partner/js/partner_tier_guard.js)
 *
 * - 設置店（tok_shop_...）でログイン中は完全に何もしない（既存機能への影響ゼロ）
 * - 紹介店（tok_spot_...）でログイン中のみ起動：
 *   1. 無料プランステータスバー（動画無料枠 残り〇/3本・割引クーポン1種類まで）
 *   2. 有料登録専用機能（年間48本AI動画企画・②紹介先へのご案内・③紹介企業一覧・グッズ予約）をロック表示
 *   3. 動画制作無料枠（3本）到達時に依頼フォームをロック表示
 */
(function () {
  "use strict";

  function detectActiveToken() {
    try {
      const p = new URLSearchParams(window.location.search);
      const urlTok = String(p.get("token") || "").trim();
      if (urlTok) return urlTok;
      const saved = String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
      if (saved) return saved;
    } catch (_) {}
    return "";
  }

  const activeToken = detectActiveToken();
  // 設置店（有料）または未認証時は完全に何もしない（0ms素通り・既存挙動100%保護）
  if (!activeToken.startsWith("tok_spot_")) {
    return;
  }

  let quotaState = { usedVideos: 0, maxFreeVideos: 3, remainingVideos: 3, loaded: false };

  function buildPaidLockCard(title, description, features = []) {
    const itemsHtml = features.length
      ? `<ul style="margin:10px auto 14px;padding-left:18px;text-align:left;max-width:440px;font-size:12.5px;color:#334155;line-height:1.7;">${features.map((f) => `<li>${f}</li>`).join("")}</ul>`
      : "";
    return `
      <div class="partner-paid-lock-overlay" style="background:linear-gradient(145deg,#fffbeb 0%,#ffffff 55%,#fdf2f8 100%);border:2px solid #f59e0b;border-radius:14px;padding:24px 20px;text-align:center;box-shadow:0 8px 24px rgba(245,158,11,0.14);margin:8px 0;">
        <div style="display:inline-flex;align-items:center;gap:6px;background:linear-gradient(135deg,#b45309,#d97706);color:#ffffff;font-size:12px;font-weight:900;padding:4px 14px;border-radius:999px;margin-bottom:10px;">
          🔒 ここは有料登録（設置店プラン）専用です
        </div>
        <h3 style="margin:0 0 8px;font-size:17px;font-weight:900;color:#0f172a;">${title}</h3>
        <p style="margin:0;font-size:13px;color:#475569;line-height:1.65;">${description}</p>
        ${itemsHtml}
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:14px;">
          <a href="https://goengirl.com/lp/" target="_blank" rel="noopener noreferrer"
            style="display:inline-flex;align-items:center;gap:6px;padding:10px 20px;border-radius:999px;background:linear-gradient(135deg,#e11d48,#f59e0b);color:#ffffff;font-size:13px;font-weight:900;text-decoration:none;box-shadow:0 4px 12px rgba(225,29,72,0.25);">
            ✨ 有料登録（設置店プラン）の詳細を見る ↗
          </a>
          <a href="tel:09010568611"
            style="display:inline-flex;align-items:center;gap:5px;padding:10px 16px;border-radius:999px;background:#ffffff;border:1.5px solid #cbd5e1;color:#1e293b;font-size:12.5px;font-weight:800;text-decoration:none;">
            📞 導入を相談する（090-1056-8611）
          </a>
        </div>
      </div>
    `;
  }

  function renderFreeStatusBanner() {
    const main = document.querySelector(".main-content") || document.querySelector("main") || document.body;
    if (!main) return;
    let banner = document.getElementById("partner-free-tier-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "partner-free-tier-banner";
      banner.style.cssText = "margin:0 0 16px;padding:12px 16px;border-radius:12px;background:linear-gradient(135deg,#ecfdf5 0%,#eff6ff 100%);border:2px solid #10b981;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;";
      main.prepend(banner);
    }
    const used = quotaState.usedVideos;
    const rem = quotaState.remainingVideos;
    banner.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:4px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="background:#059669;color:#fff;font-size:11px;font-weight:900;padding:2px 9px;border-radius:999px;">🌱 紹介店（無料プラン）</span>
          <strong style="font-size:13.5px;color:#064e3b;">動画無料枠：残り ${rem} / 3本（使用済 ${used}本）</strong>
          <span style="background:#fef3c7;color:#92400e;border:1px solid #fcd34d;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;">🎫 割引クーポン：1種類まで</span>
        </div>
        <div style="font-size:11.5px;color:#334155;">
          有料の設置店プランへアップグレードすると、<strong>年間48本AI動画企画・割引クーポン無制限・近隣紹介ネットワーク・専用キャラクター制作</strong>がすべて解放されます。
        </div>
      </div>
      <a href="https://goengirl.com/lp/" target="_blank" rel="noopener noreferrer"
        style="padding:7px 14px;border-radius:999px;background:#0284c7;color:#fff;font-size:12px;font-weight:800;text-decoration:none;white-space:nowrap;">
        有料プランを見る ↗
      </a>
    `;
  }

  function applyLocks() {
    renderFreeStatusBanner();

    // 1. ナビボタンに「🔒 有料」バッジを表示
    [
      ["nav-btn-partner-goen-network", "🔒 有料専用"],
      ["nav-btn-partner-spots-list", "🔒 有料専用"]
    ].forEach(([id, label]) => {
      const btn = document.getElementById(id);
      if (btn && !btn.querySelector(".paid-lock-pill")) {
        const pill = document.createElement("span");
        pill.className = "paid-lock-pill";
        pill.textContent = label;
        pill.style.cssText = "margin-left:6px;font-size:10px;font-weight:900;background:#fef3c7;color:#b45309;border:1px solid #f59e0b;padding:1px 6px;border-radius:999px;vertical-align:middle;";
        btn.appendChild(pill);
      }
    });

    // 2. 年間48本 AI動画企画エリアをロック
    const annualEl = document.getElementById("partner-annual-plan-embedded");
    if (annualEl && !annualEl.dataset.paidLocked) {
      annualEl.dataset.paidLocked = "1";
      annualEl.innerHTML = buildPaidLockCard(
        "📅 年間48本 AI動画企画（毎月4本・自動設計）",
        "AIが貴店の公式HP・口コミ・地域トレンドを毎月分析し、年間48本すべての動画企画・台本・構成を自動提案する機能は有料登録専用です。",
        [
          "毎月4本（年間48本）のショート動画を継続制作・納品",
          "貴店専用のオリジナルご縁ガールキャラクター制作",
          "割引クーポンの無制限発行 ＆ 近隣紹介ネットワーク利用"
        ]
      );
    }

    // 3. ② 紹介先企業・店舗へのご案内タブをロック
    const netTab = document.getElementById("tab-partner-goen-network");
    if (netTab && !netTab.dataset.paidLocked) {
      netTab.dataset.paidLocked = "1";
      netTab.innerHTML = buildPaidLockCard(
        "🤝 ② 紹介先企業・店舗へのご案内・登録",
        "近隣のおすすめ企業・店舗様へ無料PR動画のご案内を送り、相互送客ネットワークを広げる機能は有料登録（設置店プラン）専用です。",
        [
          "毎月2本の近隣店舗紹介枠で地域のファン・相互送客を拡大",
          "紹介先リストからのワンクリック動画制作依頼"
        ]
      );
    }

    // 4. ③ 紹介企業・提携先一覧タブをロック
    const spotsTab = document.getElementById("tab-partner-spots-list");
    if (spotsTab && !spotsTab.dataset.paidLocked) {
      spotsTab.dataset.paidLocked = "1";
      spotsTab.innerHTML = buildPaidLockCard(
        "🔍 ③ 紹介企業・提携先一覧（動画制作選択）",
        "全国の参加企業・紹介先スポット一覧から紹介動画を選んで制作依頼できる機能は有料登録（設置店プラン）専用です。",
        [
          "近隣・全国の承認済み提携先から紹介対象を自由に選択",
          "共同投稿・相互タグ付けで新規顧客へリーチ拡大"
        ]
      );
    }

    // 5. グッズ現地受取予約タブをロック
    const resTab = document.getElementById("tab-reservations");
    if (resTab && !resTab.dataset.paidLocked) {
      resTab.dataset.paidLocked = "1";
      resTab.innerHTML = buildPaidLockCard(
        "🎫 店舗限定グッズ 現地受取予約管理",
        "オリジナルアクリルキーホルダー・和紙ご縁印などの限定グッズ現地受取予約管理は有料登録（設置店プラン）専用です。"
      );
    }

    // 6. 割引クーポンタブへ「1種類まで」案内バナーを挿入
    const couponTab = document.getElementById("tab-partner-coupon-manage");
    if (couponTab && !document.getElementById("free-referral-coupon-note")) {
      const note = document.createElement("div");
      note.id = "free-referral-coupon-note";
      note.style.cssText = "margin:0 0 14px;padding:12px 14px;border-radius:10px;background:#fffbeb;border:1.5px solid #f59e0b;font-size:12.5px;color:#92400e;line-height:1.6;";
      note.innerHTML = `<strong>🌱 紹介店（無料プラン）の割引クーポン制限：</strong> 無料プランでは <strong>1種類のみ</strong> 発行・編集できます。<br>2種類以上の割引クーポンを無制限に発行したい場合は、<a href="https://goengirl.com/lp/" target="_blank" rel="noopener noreferrer" style="color:#b45309;font-weight:900;text-decoration:underline;">有料登録（設置店プラン）</a>をご利用ください。`;
      couponTab.prepend(note);
    }

    // 7. 動画制作無料枠（3本）到達時は依頼フォームの送信ボタンをロック
    if (quotaState.loaded && quotaState.remainingVideos <= 0) {
      const reqForm = document.getElementById("form-partner-request") || document.querySelector("#tab-request form");
      if (reqForm && !reqForm.dataset.quotaLocked) {
        reqForm.dataset.quotaLocked = "1";
        const submitBtn = reqForm.querySelector('button[type="submit"]');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.style.opacity = "0.5";
          submitBtn.style.cursor = "not-allowed";
          submitBtn.textContent = "🔒 無料枠（3本）を使い切りました（有料登録専用）";
        }
        const warn = document.createElement("div");
        warn.innerHTML = buildPaidLockCard(
          "🎬 無料動画制作枠（3本）を使い切りました",
          "4本目以降の継続制作（毎月4本・年間48本）およびAI年間動画企画は、有料登録（設置店プラン）専用です。"
        );
        reqForm.prepend(warn);
      }
    }
  }

  async function loadQuotaAndApply() {
    applyLocks();
    try {
      const res = await fetch(`/.netlify/functions/partner-requests?type=my-quota&token=${encodeURIComponent(activeToken)}`, {
        cache: "no-store"
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          quotaState = {
            usedVideos: Number(data.usedVideos || 0),
            maxFreeVideos: Number(data.maxFreeVideos || 3),
            remainingVideos: Number(data.remainingVideos ?? 3),
            loaded: true
          };
        }
      }
    } catch (_) {}
    applyLocks();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      setTimeout(loadQuotaAndApply, 180);
    });
  } else {
    setTimeout(loadQuotaAndApply, 180);
  }

  document.addEventListener("click", (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest(".nav-btn, .partner-action-card")) {
      setTimeout(applyLocks, 80);
    }
  });
})();
