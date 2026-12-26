/**
 * ご縁ガール 管理ページ：無料（紹介店） vs 有料（設置店）機能差別化＆有料ロックガード
 * (partner/js/partner_tier_guard.js)
 *
 * 【仕様根拠】
 * - 設置店（有料・tok_shop_...）：全機能無制限（このガードは何もしない・既存挙動100%保護）
 * - 紹介店（無料・tok_spot_... / tier === "free_referral"）：
 *   ✅ 使用可能：① 自店の動画制作依頼（無料枠 3本まで）／ ④ 割引クーポン登録（1種類のみ）
 *   🔒 有料登録専用ロック（使用不可）：
 *     ・年間48本 AI動画企画（#partner-annual-plan-embedded）
 *     ・② 紹介先企業・店舗へのご案内・登録（#tab-partner-goen-network）
 *     ・③ 紹介企業・提携先一覧（#tab-partner-spots-list）
 *     ・④内「🌐 アプリ＆公式HP ページ情報管理」（公式ホームページ制作・リアルタイム更新）
 *     ・グッズ現地受取予約管理（#tab-reservations）
 *     ・ダッシュボードの公式HP公開URLカード
 */
(function () {
  "use strict";

  function detectIsFreeReferral() {
    try {
      const p = new URLSearchParams(window.location.search);
      const urlTok = String(p.get("token") || "").trim();
      if (urlTok) return urlTok.startsWith("tok_spot_");
      const saved = String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
      if (saved.startsWith("tok_spot_")) return true;
      const curShop = window.partnerStore?.getCurrentShop?.();
      if (curShop?.info?.tier === "free_referral") return true;
      if (String(curShop?.info?.token || "").startsWith("tok_spot_")) return true;
    } catch (_) {}
    return false;
  }

  function detectActiveToken() {
    try {
      const p = new URLSearchParams(window.location.search);
      const urlTok = String(p.get("token") || "").trim();
      if (urlTok) return urlTok;
      return String(localStorage.getItem("goen_partner_auth_token_v1") || "").trim();
    } catch (_) {}
    return "";
  }

  // 設置店（有料）は完全に何もしない（0ms素通り）
  if (!detectIsFreeReferral()) {
    return;
  }

  const activeToken = detectActiveToken();
  let quotaState = { usedVideos: 0, maxFreeVideos: 3, remainingVideos: 3, loaded: false };
  let prefillUrls = { officialUrl: "", googleMapUrl: "", snsUrl: "" };
  let shopProfileMeta = { industry: "", name: "" };
  let freeScriptsState = { scripts: [], generating: false, error: "", loaded: false, selectedIndex: 0, approvedMap: {} };

  function escapeHtmlSafe(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function applyScriptToRequestForm(script, shouldScroll = false) {
    if (!script) return;
    const wishEl = document.getElementById("req-video-wish");
    if (wishEl) {
      const scenesText = (script.scenes || []).map((sc, i) =>
        `・画像${i + 1}（${sc.time}）：${sc.photo_guide}\n  セリフ：${sc.narration}\n  テロップ：${sc.telop}`
      ).join("\n");
      wishEl.value = [
        `【紹介店 無料PR動画 #${script.index}】${script.title}`,
        script.slot_title ? `■ 切り口：${script.slot_title}` : "",
        script.hook_3sec ? `■ 冒頭3秒フック：${script.hook_3sec}` : "",
        `■ 40秒構成＆画像4枚台本：\n${scenesText}`,
        script.caption ? `■ キャプション案：${script.caption}` : "",
        script.hashtags ? `■ ハッシュタグ：${script.hashtags}` : ""
      ].filter(Boolean).join("\n");
      wishEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
    // 設置店とまったく同じ：下の【画像1】〜【画像4】のガイド枠(.ap-slot-guide)とコメント欄プレースホルダーへ自動表示
    const scenes = Array.isArray(script.scenes) ? script.scenes : [];
    for (let i = 1; i <= 4; i++) {
      const sc = scenes[i - 1] || {};
      const desc = String(sc.photo_guide || "").trim();
      const guideEl = document.querySelector(`.ap-slot-guide[data-guide-slot="${i}"]`);
      const commentEl = document.querySelector(`.req-image-comment[data-slot="${i}"]`);
      if (guideEl) {
        if (desc) {
          guideEl.style.display = "block";
          guideEl.innerHTML = `<strong>📷 必要な画像：</strong>${escapeHtmlSafe(desc)}`;
        } else {
          guideEl.style.display = "none";
        }
      }
      if (commentEl && desc) {
        commentEl.placeholder = `例：${desc.slice(0, 45)}`;
      }
    }
    if (shouldScroll) {
      const workSec = document.getElementById("partner-monthly-video-work-section");
      if (workSec) {
        workSec.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }

  // 設置店と同じ #ap-monthly-request-plan-selector に、紹介店の無料動画3本セレクターを描画して画像1〜4ガイドと完全連動させる
  function syncFreeScriptsToRequestSelector() {
    const selectorHost = document.getElementById("ap-monthly-request-plan-selector");
    if (!selectorHost) return;
    selectorHost.style.display = "block";

    const scripts = Array.isArray(freeScriptsState.scripts) ? freeScriptsState.scripts : [];
    if (scripts.length === 0) {
      selectorHost.innerHTML = `
        <div style="background:#fffbeb;border:1.5px solid #f59e0b;border-radius:10px;padding:14px 16px;font-size:13px;color:#92400e;line-height:1.6;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <strong>📌 先に上の【STEP 3：無料動画3本分の台本をAI作成】を押してください</strong><br>
            台本3本ができると、ここに <strong>制作する動画（3本）の選択ボタン</strong> と、下の <strong>【画像1】〜【画像4】の撮影ガイド</strong> が自動で表示されます。
          </div>
          <a href="#ref-free-scripts-box" class="btn btn-primary btn-sm" style="background:#059669;border:none;text-decoration:none;white-space:nowrap;">↑ 台本3本を作成する</a>
        </div>
      `;
      return;
    }

    if (freeScriptsState.selectedIndex < 0 || freeScriptsState.selectedIndex >= scripts.length) {
      freeScriptsState.selectedIndex = 0;
    }
    const selected = scripts[freeScriptsState.selectedIndex];
    applyScriptToRequestForm(selected, false);

    selectorHost.innerHTML = `
      <div style="background:#f8fafc;border:2px solid #059669;border-radius:10px;padding:14px 16px;">
        <div style="margin-bottom:10px;">
          <strong style="font-size:14px;color:#065f46;">🎬 紹介店（無料枠3本）の動画台本から、画像を登録する1本を選択してください</strong>
          <div style="font-size:11.5px;color:#475569;margin-top:2px;">※動画を選ぶと、下の【画像1】〜【画像4】に必要な写真の案内が自動で表示されます。写真を登録して最下部の「依頼を送信する」を押せば完了です。</div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:8px;margin-bottom:12px;">
          ${scripts.map((sc, idx) => {
            const active = idx === freeScriptsState.selectedIndex;
            const approved = Boolean(freeScriptsState.approvedMap[idx]);
            return `
              <button type="button" class="ref-select-request-script" data-script-idx="${idx}" style="text-align:left;padding:10px 12px;border-radius:8px;border:2px solid ${active ? "#059669" : "#cbd5e1"};background:${active ? "#ecfdf5" : "#fff"};cursor:pointer;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;">
                  <span style="font-size:11px;font-weight:800;color:${active ? "#065f46" : "#475569"};">無料動画 #${sc.index || idx + 1}</span>
                  <span style="font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;background:${approved ? "#dcfce7" : "#f1f5f9"};color:${approved ? "#166534" : "#475569"};">${approved ? "✔ 確認済み" : "選択可"}</span>
                </div>
                <div style="font-size:12.5px;font-weight:800;color:#0f172a;line-height:1.35;">${escapeHtmlSafe(sc.title || "")}</div>
              </button>
            `;
          }).join("")}
        </div>
        <div style="background:#ffffff;border:1px solid #a7f3d0;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#1e293b;line-height:1.6;">
          <div style="font-weight:800;color:#065f46;margin-bottom:4px;">選択中（無料動画 #${selected.index || freeScriptsState.selectedIndex + 1}）：${escapeHtmlSafe(selected.title || "")}</div>
          <div style="font-size:11.5px;color:#15803d;font-weight:700;">📱 下の【画像1】〜【画像4】の青い案内を見ながら縦型 9:16 の写真を登録し、一番下の「依頼を送信する」ボタンを押してください。</div>
        </div>
      </div>
    `;

    selectorHost.querySelectorAll(".ref-select-request-script").forEach((btn) => {
      btn.onclick = () => {
        freeScriptsState.selectedIndex = Number(btn.getAttribute("data-script-idx")) || 0;
        syncFreeScriptsToRequestSelector();
      };
    });
  }

  function renderFreeScriptsPanel(container) {
    if (!container) return;
    const scripts = Array.isArray(freeScriptsState.scripts) ? freeScriptsState.scripts : [];
    const cardsHtml = scripts.length > 0
      ? `
        <div style="display:flex;flex-direction:column;gap:12px;margin-top:14px;">
          ${scripts.map((sc, idx) => {
            const isApproved = Boolean(freeScriptsState.approvedMap[idx]);
            return `
            <div style="background:#ffffff;border:${isApproved ? "2px solid #16a34a" : "1.5px solid #99f6e4"};border-radius:10px;padding:14px;box-shadow:0 2px 6px rgba(15,118,110,0.06);">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                <div>
                  <span style="display:inline-block;background:#0f766e;color:#fff;font-size:11px;font-weight:900;padding:2px 8px;border-radius:999px;margin-right:6px;">無料動画 #${sc.index || idx + 1}</span>
                  <span style="display:inline-block;background:#f0fdfa;color:#0f766e;border:1px solid #99f6e4;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;margin-right:6px;">${escapeHtmlSafe(sc.slot_title || "")}</span>
                  ${isApproved ? `<span style="display:inline-block;background:#dcfce7;color:#166534;border:1px solid #86efac;font-size:11px;font-weight:900;padding:2px 8px;border-radius:999px;">✔ 確認済み</span>` : ""}
                  <h4 style="margin:6px 0 2px;font-size:15px;font-weight:900;color:#0f172a;">🎬 ${escapeHtmlSafe(sc.title || "")}</h4>
                  ${sc.purpose ? `<div style="font-size:12px;color:#475569;">🎯 狙い：${escapeHtmlSafe(sc.purpose)}</div>` : ""}
                  ${sc.hook_3sec ? `<div style="font-size:12px;color:#b45309;font-weight:800;margin-top:2px;">⚡ 冒頭3秒フック：「${escapeHtmlSafe(sc.hook_3sec)}」</div>` : ""}
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-secondary btn-sm ref-approve-script-btn" data-script-idx="${idx}" style="font-weight:800;padding:7px 12px;background:${isApproved ? "#dcfce7" : "#f8fafc"};color:${isApproved ? "#166534" : "#334155"};border-color:${isApproved ? "#86efac" : "#cbd5e1"};">
                    ${isApproved ? "✔ 確認済み" : "✔ この台本でOK"}
                  </button>
                  <button type="button" class="btn btn-primary btn-sm ref-apply-script-btn" data-script-idx="${idx}" style="background:linear-gradient(135deg,#059669,#0d9488);border:none;font-weight:800;padding:8px 14px;white-space:nowrap;">
                    📸 この動画の画像を登録して依頼する ↓
                  </button>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:8px;margin-top:8px;">
                ${(sc.scenes || []).map((s, si) => `
                  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;font-size:11.5px;line-height:1.55;">
                    <div style="font-weight:900;color:#0369a1;margin-bottom:3px;">📷 写真${si + 1}（${escapeHtmlSafe(s.time || "")}）</div>
                    <div style="color:#0f172a;font-weight:700;margin-bottom:4px;">${escapeHtmlSafe(s.photo_guide || "")}</div>
                    <div style="color:#334155;">🗣️ ${escapeHtmlSafe(s.narration || "")}</div>
                    <div style="color:#6d28d9;font-weight:700;margin-top:2px;">📝 テロップ：${escapeHtmlSafe(s.telop || "")}</div>
                  </div>
                `).join("")}
              </div>
            </div>
          `;
          }).join("")}
        </div>
      `
      : `<div style="margin-top:10px;padding:12px;background:#ffffff;border:1px dashed #5eead4;border-radius:8px;font-size:12.5px;color:#334155;line-height:1.6;">
          上の STEP 2「選ばれる理由（5つの切り口）」の上位3つをもとに、<strong>無料枠3本分の動画台本（40秒セリフ・テロップ・用意する縦型9:16写真4枚の指示）</strong>をAIが約15秒で自動作成します。
        </div>`;

    container.innerHTML = `
      <div id="ref-free-scripts-box" style="background:linear-gradient(135deg,#ecfdf5,#f0fdfa);border:2px solid #10b981;border-radius:12px;padding:16px;margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <span style="background:#059669;color:#fff;font-size:11px;font-weight:900;padding:3px 9px;border-radius:999px;">STEP 3（無料枠3本）</span>
              <strong style="font-size:15.5px;color:#064e3b;">🎬 無料PR動画 3本分の台本 ＆ 写真4枚指示をAI自動生成</strong>
            </div>
            <div style="font-size:12px;color:#0f766e;">上位3つの切り口から、すぐ制作依頼できる40秒台本（画像4枚×10秒）を3本分作成します。</div>
          </div>
          <button type="button" id="ref-btn-generate-free-scripts" class="btn btn-primary btn-sm" ${freeScriptsState.generating ? "disabled" : ""} style="background:linear-gradient(135deg,#059669,#0d9488);border:none;font-weight:900;padding:9px 16px;font-size:13px;">
            ${freeScriptsState.generating ? "⏳ 台本3本をAI作成中…" : (scripts.length > 0 ? "🔄 台本3本を再生成する" : "✨ 無料動画3本分の台本をAI作成")}
          </button>
        </div>
        ${freeScriptsState.error ? `<div style="margin-top:8px;padding:8px 10px;border-radius:6px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:12px;font-weight:700;">⚠️ ${escapeHtmlSafe(freeScriptsState.error)}</div>` : ""}
        ${cardsHtml}
      </div>
      ${buildPaidLockCard(
        "lock-annual-plan-step3",
        "📅 年間48本（毎月4本 × 12ヶ月）AI動画企画の自動生成",
        "毎月4本（年間48本）の継続的なショート動画企画・台本・自動制作は、有料登録（設置店プラン）専用です。",
        [
          "毎月4本（年間48本）のショート動画を継続制作・納品",
          "AI検索対応の公式ホームページ制作 ＆ 縁musubiアプリ集客連携",
          "割引クーポンの無制限発行 ＆ 近隣紹介ネットワーク利用"
        ]
      )}
    `;

    const genBtn = container.querySelector("#ref-btn-generate-free-scripts");
    if (genBtn) {
      genBtn.onclick = async () => {
        if (freeScriptsState.generating) return;
        freeScriptsState.generating = true;
        freeScriptsState.error = "";
        renderFreeScriptsPanel(container);
        try {
          const urls = collectStoredUrls();
          const apHp = document.getElementById("ap-official-url")?.value?.trim() || urls.officialUrl;
          const apG = document.getElementById("ap-google-maps-url")?.value?.trim() || urls.googleMapUrl;
          const apSns = document.getElementById("ap-sns-url-0")?.value?.trim() || urls.snsUrl;
          const res = await fetch("/.netlify/functions/partner-annual-plans", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "generate_free_scripts",
              token: activeToken,
              profile: {
                store_name: shopProfileMeta.name || document.getElementById("display-partner-shop-name")?.textContent?.trim() || "",
                plan_industry: shopProfileMeta.industry || "",
                official_url: apHp,
                google_maps_url: apG,
                sns_url: apSns
              }
            })
          });
          const out = await res.json().catch(() => ({}));
          if (!res.ok || !out.ok) throw new Error(out.error || "動画台本の生成に失敗しました。");
          freeScriptsState.scripts = Array.isArray(out.freeScripts) ? out.freeScripts : [];
          freeScriptsState.loaded = true;
          freeScriptsState.selectedIndex = 0;
        } catch (err) {
          freeScriptsState.error = err?.message || "動画台本の生成に失敗しました。";
        } finally {
          freeScriptsState.generating = false;
          renderFreeScriptsPanel(container);
          syncFreeScriptsToRequestSelector();
        }
      };
    }

    container.querySelectorAll(".ref-approve-script-btn").forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute("data-script-idx"));
        freeScriptsState.approvedMap[idx] = !freeScriptsState.approvedMap[idx];
        renderFreeScriptsPanel(container);
        syncFreeScriptsToRequestSelector();
      };
    });

    container.querySelectorAll(".ref-apply-script-btn").forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute("data-script-idx"));
        if (scripts[idx]) {
          freeScriptsState.selectedIndex = idx;
          freeScriptsState.approvedMap[idx] = true;
          renderFreeScriptsPanel(container);
          syncFreeScriptsToRequestSelector();
          applyScriptToRequestForm(scripts[idx], true);
        }
      };
    });

    syncFreeScriptsToRequestSelector();
  }

  function getCurrentIndustryCopy() {
    const info = window.partnerStore?.getCurrentShop?.()?.info || {};
    const ind = shopProfileMeta.industry || String(info.plan_industry || info.category || "").trim();
    const nm = shopProfileMeta.name || String(info.name || "").trim();
    if (typeof window.resolvePartnerIndustryCopy === "function") {
      return window.resolvePartnerIndustryCopy(ind, nm);
    }
    return null;
  }

  function collectStoredUrls() {
    const info = window.partnerStore?.getCurrentShop?.()?.info || {};
    return {
      officialUrl: prefillUrls.officialUrl || String(info.officialUrl || "").trim(),
      googleMapUrl: prefillUrls.googleMapUrl || String(info.googleMapUrl || "").trim(),
      snsUrl: prefillUrls.snsUrl || String(info.snsUrl || "").trim()
    };
  }

  function applyPrefillUrlsToRequestForm() {
    const urls = collectStoredUrls();
    // 1) 上部 STEP 1 のURL入力欄へ事前登録URLを自動入力（URL入力はSTEP 1の1箇所に統一）
    const apHp = document.getElementById("ap-official-url");
    const apG = document.getElementById("ap-google-maps-url");
    const apSns = document.getElementById("ap-sns-url-0");
    if (apHp && !apHp.value.trim() && urls.officialUrl) apHp.value = urls.officialUrl;
    if (apG && !apG.value.trim() && urls.googleMapUrl) apG.value = urls.googleMapUrl;
    if (apSns && !apSns.value.trim() && urls.snsUrl) apSns.value = urls.snsUrl;

    // 2) 下部依頼フォーム側の隠しURL欄は表示せず、値だけ裏で自動同期（フォーム送信バリデーション用）
    const hpEl = document.getElementById("req-hp-url");
    const gEl = document.getElementById("req-google-url");
    const sEl = document.getElementById("req-sns-url");
    const syncedHp = (apHp && apHp.value.trim()) || urls.officialUrl;
    const syncedG = (apG && apG.value.trim()) || urls.googleMapUrl;
    const syncedSns = (apSns && apSns.value.trim()) || urls.snsUrl;
    if (hpEl && syncedHp) hpEl.value = syncedHp;
    if (gEl && syncedG) gEl.value = syncedG;
    if (sEl && syncedSns) sEl.value = syncedSns;

    // STEP 1 の入力変更も下部隠し欄へリアルタイム同期
    [
      [apHp, hpEl],
      [apG, gEl],
      [apSns, sEl]
    ].forEach(([src, dst]) => {
      if (src && dst && !src.dataset.refSyncBound) {
        src.dataset.refSyncBound = "1";
        src.addEventListener("input", () => {
          dst.value = src.value;
        });
      }
    });
  }

  function buildPaidLockCard(lockId, title, description, features = []) {
    const itemsHtml = features.length
      ? `<ul style="margin:10px auto 14px;padding-left:18px;text-align:left;max-width:440px;font-size:12.5px;color:#334155;line-height:1.7;">${features.map((f) => `<li>${f}</li>`).join("")}</ul>`
      : "";
    return `
      <div class="partner-paid-lock-overlay" data-lock-id="${lockId}" style="background:linear-gradient(145deg,#fffbeb 0%,#ffffff 55%,#fdf2f8 100%);border:2px solid #f59e0b;border-radius:14px;padding:24px 20px;text-align:center;box-shadow:0 8px 24px rgba(245,158,11,0.14);margin:8px 0;">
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

  // 非同期スクリプトが中身を上書きしても毎回確実にロックを維持するヘルパー
  function enforceContainerLock(el, lockId, title, desc, features) {
    if (!el) return;
    if (!el.querySelector(`.partner-paid-lock-overlay[data-lock-id="${lockId}"]`)) {
      el.innerHTML = buildPaidLockCard(lockId, title, desc, features);
    }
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
          有料の設置店プランへアップグレードすると、<strong>年間48本AI動画企画・公式ホームページ制作＆リアルタイム更新・割引クーポン無制限・近隣紹介ネットワーク</strong>がすべて解放されます。
        </div>
      </div>
      <a href="https://goengirl.com/lp/" target="_blank" rel="noopener noreferrer"
        style="padding:7px 14px;border-radius:999px;background:#0284c7;color:#fff;font-size:12px;font-weight:800;text-decoration:none;white-space:nowrap;">
        有料プランを見る ↗
      </a>
    `;
  }

  let isApplyingLocks = false;
  function applyLocks() {
    if (isApplyingLocks) return;
    if (!detectIsFreeReferral()) return;
    isApplyingLocks = true;
    try {
      applyLocksInner();
    } finally {
      isApplyingLocks = false;
    }
  }

  function applyLocksInner() {
    renderFreeStatusBanner();

    // 1. サイドバー・トップバーを紹介店（無料プラン）表記へ完全切替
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
    const resNavBtn = document.querySelector('.nav-btn[data-tab="reservations"]');
    if (resNavBtn && !resNavBtn.querySelector(".paid-lock-pill")) {
      const pill = document.createElement("span");
      pill.className = "paid-lock-pill";
      pill.textContent = "🔒 有料専用";
      pill.style.cssText = "margin-left:6px;font-size:10px;font-weight:900;background:#fef3c7;color:#b45309;border:1px solid #f59e0b;padding:1px 6px;border-radius:999px;vertical-align:middle;";
      resNavBtn.appendChild(pill);
    }
    const delivBadge = document.getElementById("badge-delivery-count");
    if (delivBadge) {
      delivBadge.textContent = `無料 残${quotaState.remainingVideos}本`;
      delivBadge.style.background = "#059669";
    }
    const topStatus = document.getElementById("topbar-status-badge");
    if (topStatus) {
      topStatus.innerHTML = `<span>● プラン: <strong>紹介店（無料プラン）</strong></span>`;
    }

    // 2. ダッシュボード（#tab-dashboard）を紹介店専用に完全整理（設置店専用の48本・毎月4本・パネル・グッズ・現地受取予約を除去）
    enforceContainerLock(
      document.getElementById("card-my-store-webapp-url"),
      "lock-dashboard-hp",
      "🌐 AI検索対応の公式ホームページ制作 ＆ アプリ集客連携",
      "有料登録（設置店プラン）すると、AI検索（GEO/SEO）対応の公式ホームページ制作が可能になり、縁musubiアプリとの集客連携がご利用いただけます。",
      [
        "AI検索（ChatGPT・Gemini・Google AI）に選ばれる公式ホームページ制作",
        "公式HPから縁musubiアプリ（無料会員登録・割引クーポン・来店チェックイン）へ自動集客連携",
        "1回入力するだけで公式HPと縁musubiアプリの両方へリアルタイム同時反映"
      ]
    );

    const dashTab = document.getElementById("tab-dashboard");
    if (dashTab) {
      // 2-a. 「はじめての方はここから」2アクションカードを紹介店向け（①動画無料3本 / ④アプリ＆クーポン1種類）へ差替
      const firstActions = dashTab.querySelector(".partner-first-actions");
      if (firstActions && !firstActions.dataset.referralRendered) {
        firstActions.dataset.referralRendered = "1";
        firstActions.innerHTML = `
          <div class="partner-first-actions-head">
            <div><span class="partner-eyebrow">🌱 紹介店（無料プラン）</span><h2>まずは、次の2つから始められます</h2></div>
          </div>
          <div class="partner-action-grid" style="grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 16px;">
            <button class="partner-action-card" onclick="switchTab('request')" style="border: 2px solid #059669; background: #ecfdf5; text-align: left; padding: 20px 22px; cursor: pointer; border-radius: 12px;">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
                <span style="background: #059669; color: #fff; font-size: 16px; font-weight: 800; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px;">①</span>
                <span style="font-size: 11px; background: #059669; color: #fff; padding: 3px 8px; border-radius: 4px; font-weight: 700;">無料枠 3本まで</span>
              </div>
              <strong style="color: #065f46; font-size: 16px; display: block; margin-bottom: 8px;">自店のPR動画を依頼 ＆ 選ばれる理由AI</strong>
              <div style="font-size: 12.5px; color: #334155; line-height: 1.7; background: rgba(255,255,255,0.8); border: 1px solid #a7f3d0; border-radius: 8px; padding: 10px 12px;">
                <div><strong style="color:#059669;">【URL登録＆AI分析】</strong> URLから「選ばれる理由（5つの切り口）」をAI自動作成</div>
                <div style="margin-top:4px;"><strong style="color:#0284c7;">【無料動画依頼】</strong> 縦型（9:16）写真4枚を送るだけでPRショート動画を無料制作</div>
              </div>
            </button>
            <button class="partner-action-card" onclick="switchTab('partner-coupon-manage')" style="border: 2px solid #d97706; background: #fffbeb; text-align: left; padding: 20px 22px; cursor: pointer; border-radius: 12px;">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
                <span style="background: #d97706; color: #fff; font-size: 16px; font-weight: 800; width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px;">④</span>
                <span style="font-size: 11px; background: #d97706; color: #fff; padding: 3px 8px; border-radius: 4px; font-weight: 700;">アプリ掲載＆クーポン</span>
              </div>
              <strong style="color: #92400e; font-size: 16px; display: block; margin-bottom: 8px;">割引クーポン（1種類）＆ 縁musubiアプリ管理</strong>
              <div style="font-size: 12.5px; color: #334155; line-height: 1.7; background: rgba(255,255,255,0.8); border: 1px solid #fde68a; border-radius: 8px; padding: 10px 12px;">
                <div><strong style="color:#b45309;">【割引クーポン】</strong> 紹介店は1種類まで無料登録可能（有料登録は無制限）</div>
                <div style="margin-top:4px;"><strong style="color:#0284c7;">【アプリ情報管理】</strong> 縁musubiアプリの基本情報・写真・リアルタイム案内を即時更新</div>
              </div>
            </button>
          </div>
        `;
      }

      // 2-b. 「動画運用ルール（毎月4本…）」を紹介店専用ご利用ガイドへ差替
      const ruleTitle = document.getElementById("monthly-rule-title");
      const ruleSection = ruleTitle ? ruleTitle.closest("section") : null;
      if (ruleSection && !ruleSection.dataset.referralRendered) {
        ruleSection.dataset.referralRendered = "1";
        ruleSection.innerHTML = `
          <strong style="font-size: 14.5px; color: #065f46;" id="monthly-rule-title">🌱 紹介店（無料プラン）ご利用ガイド</strong>
          <ul style="margin: 6px 0 0; padding-left: 20px;">
            <li><strong>PRショート動画を無料制作（3本まで）：</strong>自店のURLと縦型（9:16）写真4枚を登録するだけで、担当ご縁ガールがPRショート動画を無料制作します。</li>
            <li><strong>👑 選ばれる理由AI（5つの切り口）：</strong>①タブのSTEP 1・2から、AIが貴店の強みと選ばれる理由を自動作成できます。</li>
            <li><strong>縁musubiアプリ掲載 ＆ 割引クーポン（1種類まで）：</strong>④タブからアプリ上の店舗情報・リアルタイム案内・割引クーポン1種類をいつでも更新できます。</li>
            <li><strong>有料登録（設置店プラン）で全機能解放：</strong>年間48本AI動画企画・AI検索対応公式ホームページ制作＆アプリ集客連携・クーポン無制限・近隣紹介ネットワーク・等身大パネル＆グッズ連携がご利用いただけます。</li>
          </ul>
        `;
      }

      // 2-c. KPIグリッドを紹介店専用3カード（無料動画枠3本 / クーポン1種類 / 運営への問い合わせ）へ差替
      const kpiGrid = dashTab.querySelector(".kpi-grid");
      if (kpiGrid) {
        const inquiryStatus = document.getElementById("kpi-inquiry-status")?.textContent || "なし";
        const inquiryDesc = document.getElementById("kpi-inquiry-desc")?.textContent || "直近のやり取り完了";
        kpiGrid.innerHTML = `
          <div class="kpi-card" style="border-left: 4px solid #059669;">
            <span class="kpi-label">紹介店 無料動画制作枠（全3本） <span>🎬</span></span>
            <div class="kpi-value" style="color: #059669;">残 ${quotaState.remainingVideos} <small style="font-size:14px; font-weight:normal;">/ 3本</small></div>
            <span class="kpi-desc" id="kpi-annual-delivered-desc">使用済み ${quotaState.usedVideos}本 ／ 残り ${quotaState.remainingVideos}本</span>
          </div>
          <div class="kpi-card gold">
            <span class="kpi-label">割引クーポン登録枠（無料プラン） <span>🎟️</span></span>
            <div class="kpi-value" style="color: #b45309;">1種類 <small style="font-size:14px; font-weight:normal;">まで</small></div>
            <span class="kpi-desc">有料登録（設置店プラン）で無制限</span>
          </div>
          <div class="kpi-card pink">
            <span class="kpi-label">運営への問い合わせ <span>💬</span></span>
            <div class="kpi-value" id="kpi-inquiry-status">${inquiryStatus}</div>
            <span class="kpi-desc" id="kpi-inquiry-desc">${inquiryDesc}</span>
          </div>
        `;
      }

      // 2-d. 「🪧 等身大パネル ＆ 🛍️ 限定グッズのお届け状況」カードを紹介店では完全非表示
      const supplyBadge = document.getElementById("supply-chain-overall-badge");
      const supplyCard = supplyBadge ? supplyBadge.closest(".card") : null;
      if (supplyCard) {
        supplyCard.style.display = "none";
      }

      // 2-e. 「🚀 今月やるべきこと（年間48本・今月分4本）」カードを紹介店専用2ステップへ差替
      const grid2 = dashTab.querySelector(".grid-2");
      const todoCard = grid2 ? grid2.firstElementChild : null;
      if (todoCard && !todoCard.dataset.referralRendered && todoCard.textContent?.includes("年間48本")) {
        todoCard.dataset.referralRendered = "1";
        todoCard.innerHTML = `
          <div class="card-header">
            <h3 class="card-title"><span class="icon">🚀</span> はじめにやること（紹介店・かんたん2ステップ）</h3>
          </div>
          <ol style="padding-left: 20px; font-size: 13px; line-height: 1.8; color: var(--text-main);">
            <li style="margin-bottom: 14px;">
              <strong style="color: #059669;">【ステップ①】自店のPR動画制作を依頼する（無料枠3本まで）</strong><br>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px; line-height: 1.6;">
                ・<strong>URL確認 ＆ 選ばれる理由AI：</strong>自店URLから5つの切り口をAI自動作成。<br>
                ・<strong>動画制作を依頼：</strong>伝えたい内容と縦型（9:16）写真4枚を送るだけ。
              </div>
            </li>
            <li>
              <strong style="color: #b45309;">【ステップ②】縁musubiアプリ情報 ＆ 割引クーポン（1種類）を登録</strong><br>
              <div style="font-size: 12px; color: var(--text-muted); margin-top: 4px; line-height: 1.6;">
                ・営業時間・見どころやおすすめ写真・リアルタイム案内・割引クーポン1種類をいつでも更新できます。
              </div>
            </li>
          </ol>
          <div style="margin-top: 18px; display: flex; gap: 10px; flex-wrap: wrap;">
            <button class="btn btn-primary btn-sm" onclick="switchTab('request')">① 自店のPR動画を依頼する</button>
            <button class="btn btn-secondary btn-sm" onclick="switchTab('partner-coupon-manage')">④ クーポン・アプリ情報管理へ</button>
          </div>
        `;
      }
    }

    // 3. ①タブの「設置店・年間48本・今月分4本」表記を紹介店（無料プラン：3本まで）専用UIへ自動切替
    const reqTab = document.getElementById("tab-request");
    if (reqTab) {
      // 最上部の「年間48本／今月分4本」2ステップ案内バーを紹介店向けへ差し替え
      const firstDiv = reqTab.firstElementChild;
      if (firstDiv && !firstDiv.id && firstDiv.textContent && firstDiv.textContent.includes("年間48本")) {
        firstDiv.style.background = "linear-gradient(135deg, #065f46, #047857)";
        firstDiv.innerHTML = `
          <div style="font-size: 13px; line-height: 1.6;">
            <strong style="font-size: 14.5px; color: #a7f3d0;">🌱 紹介店（無料プラン）自店PR動画 制作依頼（無料枠：残り ${quotaState.remainingVideos} / 3本）</strong><br>
            <span>お店の紹介URL・伝えたい内容・縦型（9:16）写真4枚を登録するだけで、担当ご縁ガールがPRショート動画を制作します。</span>
          </div>
          <a href="#partner-monthly-video-work-section" style="background: rgba(255,255,255,0.2); color: #fff; text-decoration: none; padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 800;">動画依頼フォームへ ↓</a>
        `;
      }

      // 依頼カードの見出し・サブタイトルを紹介店（無料枠3本）表記へ変更
      const workSec = document.getElementById("partner-monthly-video-work-section");
      if (workSec) {
        const titleEl = workSec.querySelector(".card-title");
        if (titleEl && titleEl.textContent.includes("年間企画")) {
          titleEl.innerHTML = `<span class="icon">📸</span> 紹介店（無料プラン）PR動画の制作を依頼する（無料枠：残り ${quotaState.remainingVideos} / 3本）`;
        }
        const subEl = workSec.querySelector(".card-subtitle");
        if (subEl && subEl.textContent.includes("年間48本")) {
          subEl.textContent = "公式HPやSNSのURL・動画で紹介してほしい内容・縦型9:16の写真（4枚）を登録して送信してください。（無料プランでは合計3本まで依頼できます）";
        }
        const badgeEl = workSec.querySelector(".card-header .badge");
        if (badgeEl) {
          badgeEl.textContent = `無料枠 残り${quotaState.remainingVideos}/3本`;
          badgeEl.style.background = "#059669";
        }
        // 有料専用の②③遷移ボタンのみ非表示（#ap-monthly-request-plan-selector は設置店と同じく紹介店3本セレクターとして活用！）
        workSec.querySelectorAll("button[onclick*='partner-goen-network'], button[onclick*='partner-spots-list']").forEach((b) => {
          b.style.display = "none";
        });
        syncFreeScriptsToRequestSelector();

        // 紹介店（無料プラン）はURL入力を上部のSTEP 1へ一本化し、下部依頼フォームでは「動画希望内容」のみを表示
        const hpInput = document.getElementById("req-hp-url");
        const hiddenWrap = hpInput ? hpInput.closest('div[aria-hidden="true"]') : null;
        if (hiddenWrap && !hiddenWrap.dataset.referralOpened) {
          hiddenWrap.dataset.referralOpened = "1";
          hiddenWrap.style.display = "block";
          hiddenWrap.removeAttribute("aria-hidden");
          hiddenWrap.style.cssText = "display:block;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:10px;padding:14px 16px;margin-bottom:18px;";
          // 下部フォーム側のURL入力欄はSTEP 1と重複するため非表示のまま維持（値のみ裏で同期）
          const urlBox = document.getElementById("self-urls-inputs-container");
          if (urlBox) {
            urlBox.style.display = "none";
          }
          const wishInput = document.getElementById("req-video-wish");
          if (wishInput && !wishInput.previousElementSibling?.classList?.contains("ref-field-lbl")) {
            const cp = getCurrentIndustryCopy();
            const wl = document.createElement("label");
            wl.id = "ref-video-wish-lbl";
            wl.className = "ref-field-lbl";
            wl.textContent = cp?.videoWishLabel || "🎬 動画で紹介してほしい内容・おすすめポイント・こだわり";
            wl.style.cssText = "display:block;font-size:12.5px;font-weight:800;color:#0f172a;margin:0 0 6px;";
            wishInput.classList.add("form-input");
            wishInput.rows = 3;
            wishInput.placeholder = cp?.videoWishPlaceholder || "例：一番のおすすめや強み、初めての方でも安心なポイントを伝えたい 等";
            wishInput.parentNode.insertBefore(wl, wishInput);
          }
        }
        // 非同期で業種情報が届いた場合もラベル・プレースホルダーを最新業種へ同期
        const cpNow = getCurrentIndustryCopy();
        const wishLbl = document.getElementById("ref-video-wish-lbl");
        const wishInputNow = document.getElementById("req-video-wish");
        if (cpNow && wishLbl) wishLbl.textContent = cpNow.videoWishLabel;
        if (cpNow && wishInputNow) wishInputNow.placeholder = cpNow.videoWishPlaceholder;
        applyPrefillUrlsToRequestForm();
      }
    }

    // 3-b. ダッシュボードの年間48本KPI表記を紹介店（無料枠3本）へ補正
    const kpiDesc = document.getElementById("kpi-annual-delivered-desc");
    if (kpiDesc) {
      kpiDesc.textContent = `紹介店 無料枠：残り ${quotaState.remainingVideos} / 3本（使用済 ${quotaState.usedVideos}本）`;
    }

    // 3-c. 年間48本企画エリア：
    //   - 紹介店（無料プラン）では「年間動画企画マネージャー（48本）」「年間確認進捗（全48本）」「〇月の確認進捗（4本）」を出さず、
    //     紹介店専用の「自店URL登録 ＆ 👑 選ばれる理由AI（5つの切り口）」見出しへ切替！
    //   - STEP 1（URL確認）と STEP 2（👑 選ばれる理由AI：5つの切り口をAI自動生成）は紹介店でもそのまま使用可能！
    //   - STEP 3（年間48本AI動画企画の自動生成パネル）のみ有料専用ロック！
    const annualEl = document.getElementById("partner-annual-plan-embedded");
    if (annualEl) {
      const cardHeader = annualEl.querySelector(".card > .card-header");
      if (cardHeader && cardHeader.textContent && (cardHeader.textContent.includes("年間48本") || cardHeader.textContent.includes("年間動画企画マネージャー"))) {
        cardHeader.style.background = "linear-gradient(135deg,#ecfdf5,#f0fdfa)";
        cardHeader.style.borderBottom = "1.5px solid #99f6e4";
        cardHeader.innerHTML = `
          <div>
            <div style="font-size:11.5px;font-weight:800;color:#0f766e;margin-bottom:3px;">🌱 紹介店（無料プラン）｜無料動画枠：残り ${quotaState.remainingVideos} / 3本</div>
            <h2 class="card-title" style="color:#064e3b;font-size:19px;margin:0;">自店URL登録 ＆ 👑 選ばれる理由AI（5つの切り口）</h2>
            <p class="card-subtitle" style="color:#0f766e;margin:4px 0 0;">
              公式HP・Googleマップ・SNSのURLを登録すると、AIが「貴店が選ばれる理由（5つの切り口）」を自動作成します。動画制作は下の依頼フォームから無料枠3本までご依頼いただけます。
            </p>
          </div>
        `;
      }
      // 「📊 年間確認進捗（全48本）」「📅 〇月の確認進捗（4本）」の進捗グリッドを紹介店では完全非表示
      annualEl.querySelectorAll("div").forEach((div) => {
        if (div.style && div.style.display === "grid" && div.textContent && div.textContent.includes("年間確認進捗")) {
          div.style.display = "none";
          div.dataset.hiddenForFreeReferral = "1";
        }
      });
      // STEP 1 説明文の「STEP 3（年間48本企画）」表記を紹介店向けに補正
      annualEl.querySelectorAll("p").forEach((p) => {
        if (p.textContent && p.textContent.includes("STEP 3（年間48本企画）")) {
          p.innerHTML = "まずは自店の <strong>公式ホームページ・Googleマップ・SNSのURL</strong> を入力して保存してください。そのあと下の <strong>STEP 2（選ばれる理由AI）</strong> のボタンを押すだけで、貴店が選ばれる5つの切り口が自動完成します。";
        }
      });

      // STEP 2（#ap-because-matrix-panel）内の「年間48本」表記を紹介店向けに書き換え
      // 案B：5個すべて表示し、第1〜第3優先＝無料動画3本枠の対象／第4〜第5優先＝有料プラン（年間48本）で動画化可能と明示
      const becausePanel = annualEl.querySelector("#ap-because-matrix-panel");
      if (becausePanel) {
        becausePanel.querySelectorAll("div, p").forEach((el) => {
          if (el.children.length > 0) return;
          const t = el.textContent || "";
          if (t.includes("年間48本のショート動画企画")) {
            el.textContent = "上位3つ（第1〜第3優先）が無料動画3本枠の対象です（▲▼で順位入替可）。残り2つも含めて毎月発信したい場合は有料プラン（年間48本）で動画化できます。";
          } else if (t.includes("STEP 3：年間48本企画をAI自動生成")) {
            el.textContent = "✅ STEP 2 完了：上位3つの切り口をもとに、下のSTEP 3から無料動画3本分の台本をAI作成できます。";
          } else if (t.includes("年間48本企画と連動中です")) {
            el.textContent = t.replace("年間48本企画と連動中です", "上位3つが無料動画3本枠と連動中です");
          } else if (t.includes("48本企画での役割")) {
            el.textContent = t.replace("48本企画での役割", "PR動画での役割");
          }
        });
        const confirmBtn = becausePanel.querySelector("#ap-btn-confirm-because");
        if (confirmBtn) {
          confirmBtn.textContent = "✅ 上位3つで決定して折りたたむ（下の無料動画3本台本へ）";
        }
        becausePanel.querySelectorAll(".ap-bm-slot-card[data-because-priority]").forEach((card) => {
          const p = Number(card.getAttribute("data-because-priority") || 0);
          if (!card.querySelector(".ref-because-tier-pill")) {
            const pill = document.createElement("div");
            pill.className = "ref-because-tier-pill";
            if (p >= 1 && p <= 3) {
              pill.style.cssText = "display:inline-flex;align-items:center;gap:4px;margin-bottom:6px;padding:3px 9px;border-radius:999px;background:#dcfce7;color:#166534;border:1px solid #86efac;font-size:11px;font-weight:900;";
              pill.textContent = `✅ 無料動画 3本枠の対象（無料動画 #${p} に反映）`;
            } else {
              pill.style.cssText = "display:inline-flex;align-items:center;gap:4px;margin-bottom:6px;padding:3px 9px;border-radius:999px;background:#fffbeb;color:#b45309;border:1px solid #f59e0b;font-size:11px;font-weight:900;";
              pill.textContent = "🔒 有料プラン（年間48本）で動画化可能 ※▲で3位以内に上げると無料枠の対象になります";
              card.style.border = "1.5px dashed #f59e0b";
              card.style.background = "#fffdf7";
            }
            card.prepend(pill);
          }
        });
      }

      // STEP 3：紹介店（無料プラン）では「無料動画3本分の台本AI生成」＋「年間48本は有料登録専用」の2段構成へ確実に置換
      const startMonthSel = annualEl.querySelector("#ap-start-month-select");
      const step3Container = startMonthSel
        ? startMonthSel.closest('div[style*="border-radius:12px"]')
        : (becausePanel ? becausePanel.nextElementSibling : null);
      if (step3Container && !step3Container.querySelector("#ref-free-scripts-box")) {
        renderFreeScriptsPanel(step3Container);
      }

      // STEP 3の下にある「年間48本動画企画はまだ生成されていません」空状態ボックスも紹介店では非表示
      annualEl.querySelectorAll("div").forEach((div) => {
        if (div.querySelector("h3") && div.querySelector("h3").textContent?.includes("年間48本動画企画はまだ生成されていません")) {
          div.style.display = "none";
        }
      });

      // 非同期再描画（partner_annual_plan.js の renderUI）で STEP 3 等が復活しないよう1回だけオブザーバを張る
      if (!annualEl.dataset.refGuardObserved) {
        annualEl.dataset.refGuardObserved = "1";
        const obs = new MutationObserver(() => {
          if (!isApplyingLocks) {
            setTimeout(applyLocks, 20);
          }
        });
        obs.observe(annualEl, { childList: true });
      }
    }

    // 4. ② 紹介先企業・店舗へのご案内タブをロック
    enforceContainerLock(
      document.getElementById("tab-partner-goen-network"),
      "lock-goen-network",
      "🤝 ② 紹介先企業・店舗へのご案内・登録",
      "近隣のおすすめ企業・店舗様へ無料PR動画のご案内を送り、相互送客ネットワークを広げる機能は有料登録（設置店プラン）専用です。",
      [
        "毎月2本の近隣店舗紹介枠で地域のファン・相互送客を拡大",
        "紹介先リストからのワンクリック動画制作依頼"
      ]
    );

    // 5. ③ 紹介企業・提携先一覧タブをロック
    enforceContainerLock(
      document.getElementById("tab-partner-spots-list"),
      "lock-spots-list",
      "🔍 ③ 紹介企業・提携先一覧（動画制作選択）",
      "全国の参加企業・紹介先スポット一覧から紹介動画を選んで制作依頼できる機能は有料登録（設置店プラン）専用です。",
      [
        "近隣・全国の承認済み提携先から紹介対象を自由に選択",
        "共同投稿・相互タグ付けで新規顧客へリーチ拡大"
      ]
    );

    // 6. グッズ現地受取予約タブをロック
    enforceContainerLock(
      document.getElementById("tab-reservations"),
      "lock-reservations",
      "🎫 店舗限定グッズ 現地受取予約管理",
      "オリジナルアクリルキーホルダー・和紙ご縁印などの限定グッズ現地受取予約管理は有料登録（設置店プラン）専用です。"
    );

    // 7. ④ 割引クーポン・アプリ＆公式HP管理：
    //    - 割引クーポン：1種類まで登録可（有料は無制限）
    //    - 縁musubiアプリ ページ情報管理：有料登録と同じく情報登録・変更可能（右側プレビューもアプリ実画面を表示）
    //    - 公式ホームページ制作＆アプリ集客連携：有料登録専用ロック案内を表示
    const couponTab = document.getElementById("tab-partner-coupon-manage");
    if (couponTab) {
      if (!couponTab.querySelector("#free-referral-coupon-note")) {
        const note = document.createElement("div");
        note.id = "free-referral-coupon-note";
        note.style.cssText = "max-width:1280px;margin:0 auto 14px;padding:12px 14px;border-radius:10px;background:#fffbeb;border:1.5px solid #f59e0b;font-size:12.5px;color:#92400e;line-height:1.6;";
        note.innerHTML = `<strong>🌱 紹介店（無料プラン）のご利用範囲：</strong> 割引クーポンは <strong>1種類まで</strong>（有料登録は無制限）／ <strong>縁musubiアプリの情報登録・変更は有料登録と同じくご利用可能</strong>です。<br>※ <strong>AI検索対応の公式ホームページ制作・アプリとの集客連携</strong>は有料登録（設置店プラン）専用です。`;
        couponTab.prepend(note);
      }

      const pageSubBtn = couponTab.querySelector('.pcm-subtab-btn[data-subtab="page"]');
      if (pageSubBtn && !pageSubBtn.dataset.referralLabelSet) {
        pageSubBtn.dataset.referralLabelSet = "1";
        pageSubBtn.textContent = "📱 縁musubiアプリ ページ情報管理（公式HP制作は有料専用）";
      }

      const unifiedPanel = couponTab.querySelector("#pcm-panel-unified-page");
      if (unifiedPanel) {
        // 公開HP URL欄を「AI検索対応公式HP制作（有料登録専用）」案内ボックスへ置換
        const hpUrlRow = unifiedPanel.querySelector("#pcm-hp-url-display")?.parentElement;
        if (hpUrlRow && !hpUrlRow.dataset.referralHpLocked) {
          hpUrlRow.dataset.referralHpLocked = "1";
          hpUrlRow.style.cssText = "background:linear-gradient(135deg,#fffbeb,#fdf2f8);border:1.5px solid #f59e0b;border-radius:10px;padding:10px 12px;margin-bottom:12px;";
          hpUrlRow.innerHTML = `
            <div style="font-size:12px;font-weight:900;color:#b45309;margin-bottom:3px;">🔒 公式ホームページ制作・集客連携（有料登録専用）</div>
            <div style="font-size:11.5px;color:#334155;line-height:1.6;">
              有料登録（設置店プラン）すると、<strong>AI検索対応の公式ホームページ制作</strong>が可能になり、<strong>縁musubiアプリとの集客連携</strong>ができます。<br>
              （※下の入力欄から<strong>縁musubiアプリ店舗ページ</strong>の情報登録・変更・リアルタイムお知らせ更新はそのままご利用いただけます）
            </div>
          `;
        }

        // 保存ボタン文言をアプリ向けへ調整
        const saveBtn = unifiedPanel.querySelector("#pcm-unified-save-btn");
        if (saveBtn && saveBtn.textContent.includes("公式HP")) {
          saveBtn.textContent = "💾 保存して縁musubiアプリへ即反映";
        }
        const prodSaveBtn = unifiedPanel.querySelector("#pcm-hp-prod-save-btn");
        if (prodSaveBtn) {
          const cp = getCurrentIndustryCopy();
          if (cp?.highlightsSaveBtnApp) {
            prodSaveBtn.textContent = cp.highlightsSaveBtnApp;
          } else if (prodSaveBtn.textContent.includes("両方")) {
            prodSaveBtn.textContent = "💾 おすすめ情報（写真含む）を保存して縁musubiアプリへ即反映";
          }
        }
        const postBtn = unifiedPanel.querySelector("#pcm-unified-post-btn");
        if (postBtn && postBtn.textContent.includes("両方")) {
          postBtn.textContent = "📢 縁musubiアプリへリアルタイム公開";
        }

        // 右側プレビュー：初期表示を「📱 縁musubiアプリを見る」に自動切替、「🌐 公式ホームページを見る」は有料ロック案内を表示
        const hpPreviewBtn = unifiedPanel.querySelector("#pcm-preview-mode-hp");
        const appPreviewBtn = unifiedPanel.querySelector("#pcm-preview-mode-app");
        const previewFrame = unifiedPanel.querySelector("#pcm-unified-preview-frame");
        if (hpPreviewBtn && !hpPreviewBtn.dataset.referralHpLockBound) {
          hpPreviewBtn.dataset.referralHpLockBound = "1";
          hpPreviewBtn.textContent = "🔒 公式ホームページ（有料専用）";
          hpPreviewBtn.style.background = "#fffbeb";
          hpPreviewBtn.style.color = "#b45309";
          hpPreviewBtn.style.borderColor = "#f59e0b";
          hpPreviewBtn.onclick = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            let lockBox = unifiedPanel.querySelector("#pcm-referral-hp-preview-lock");
            if (!lockBox && previewFrame) {
              lockBox = document.createElement("div");
              lockBox.id = "pcm-referral-hp-preview-lock";
              previewFrame.parentNode.insertBefore(lockBox, previewFrame);
            }
            if (lockBox) {
              lockBox.style.display = "block";
              lockBox.innerHTML = buildPaidLockCard(
                "lock-hp-preview",
                "🌐 AI検索対応の公式ホームページ制作 ＆ アプリ集客連携",
                "有料登録（設置店プラン）すると、AI検索対応の公式ホームページ制作が可能になり、縁musubiアプリとの集客連携（公式HP→無料会員登録→割引クーポン・来店スタンプ）が自動連動します。",
                [
                  "AI検索（ChatGPT・Gemini・Google AI）に選ばれる公式ホームページ制作",
                  "縁musubiアプリと連動したリアルタイムお知らせ・おすすめ商品・ショート動画掲載",
                  "割引クーポンの無制限発行 ＆ 年間48本AI動画企画"
                ]
              );
            }
            if (previewFrame) previewFrame.style.display = "none";
          };
        }
        if (appPreviewBtn && !appPreviewBtn.dataset.referralAppHooked) {
          appPreviewBtn.dataset.referralAppHooked = "1";
          appPreviewBtn.addEventListener("click", () => {
            const lockBox = unifiedPanel.querySelector("#pcm-referral-hp-preview-lock");
            if (lockBox) lockBox.style.display = "none";
            if (previewFrame) previewFrame.style.display = "block";
          });
          // 初回はアプリプレビューを自動選択
          if (!unifiedPanel.hidden) {
            appPreviewBtn.click();
          }
        }
      }
    }

    // 8. 動画制作無料枠（3本）到達時は依頼フォームの送信ボタンをロック
    if (quotaState.loaded && quotaState.remainingVideos <= 0) {
      const reqForm = document.getElementById("form-video-request") || document.getElementById("form-partner-request") || document.querySelector("#tab-request form");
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
          "lock-video-quota",
          "🎬 無料動画制作枠（3本）を使い切りました",
          "4本目以降の継続制作（毎月4本・年間48本）およびAI年間動画企画は、有料登録（設置店プラン）専用です。"
        );
        reqForm.prepend(warn);
      }
    }
  }

  async function loadQuotaAndApply() {
    applyLocks();
    if (activeToken) {
      try {
        const [qRes, authRes, planRes] = await Promise.all([
          fetch(`/.netlify/functions/partner-requests?type=my-quota&token=${encodeURIComponent(activeToken)}`, { cache: "no-store" }).catch(() => null),
          fetch(`/.netlify/functions/partner-auth?token=${encodeURIComponent(activeToken)}`, { cache: "no-store" }).catch(() => null),
          fetch(`/.netlify/functions/partner-annual-plans?token=${encodeURIComponent(activeToken)}`, { cache: "no-store" }).catch(() => null)
        ]);
        if (qRes && qRes.ok) {
          const data = await qRes.json();
          if (data && data.ok) {
            quotaState = {
              usedVideos: Number(data.usedVideos || 0),
              maxFreeVideos: Number(data.maxFreeVideos || 3),
              remainingVideos: Number(data.remainingVideos ?? 3),
              loaded: true
            };
          }
        }
        if (authRes && authRes.ok) {
          const authData = await authRes.json();
          const info = authData?.shop?.info || {};
          prefillUrls = {
            officialUrl: String(info.officialUrl || "").trim(),
            googleMapUrl: String(info.googleMapUrl || "").trim(),
            snsUrl: String(info.snsUrl || "").trim()
          };
          shopProfileMeta = {
            industry: String(info.plan_industry || info.category || "").trim(),
            name: String(info.name || "").trim()
          };
        }
        if (planRes && planRes.ok) {
          const planData = await planRes.json().catch(() => ({}));
          if (Array.isArray(planData?.freeScripts) && planData.freeScripts.length > 0) {
            freeScriptsState.scripts = planData.freeScripts;
            freeScriptsState.loaded = true;
            const existingBox = document.getElementById("ref-free-scripts-box");
            if (existingBox && existingBox.parentElement) {
              renderFreeScriptsPanel(existingBox.parentElement);
            }
          }
        }
      } catch (_) {}
    }
    applyLocks();
  }

  // 非同期描画（partner_annual_plan.js / partner_coupon_manage.js 等）による上書きを確実に再ロック
  function startInitialLockGuard() {
    loadQuotaAndApply();
    let ticks = 0;
    const timer = setInterval(() => {
      applyLocks();
      ticks += 1;
      if (ticks >= 16) clearInterval(timer);
    }, 350);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      setTimeout(startInitialLockGuard, 120);
    });
  } else {
    setTimeout(startInitialLockGuard, 120);
  }

  document.addEventListener("click", (ev) => {
    if (ev.target && ev.target.closest && ev.target.closest(".nav-btn, .partner-action-card, .pcm-subtab-btn")) {
      setTimeout(applyLocks, 60);
      setTimeout(applyLocks, 260);
    }
  });
})();
