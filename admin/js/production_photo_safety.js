/**
 * 運営側・動画制作画面用：AI写真安全性チェック UI モジュール
 * (admin/js/production_photo_safety.js)
 *
 * - 既存の admin/production.js には一切干渉せず独立動作
 * - 画面上に表示されている店舗写真（依頼写真・手動写真・登録写真）を自動で縮小し、
 *   /.netlify/functions/admin-photo-safety-check へ送って
 *   「顔（肖像権）・透かし/他社ロゴ・フリー素材/転載・キャラ二重リスク・動画向き品質」を自動判定する。
 * - Googleマップからの自動取得は行わず、登録承諾＋公開前承認と組み合わせて安全運用を支援する。
 */
(function () {
  "use strict";

  const API_URL = "/.netlify/functions/admin-photo-safety-check";

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function getAuthHeaders() {
    const headers = { "Content-Type": "application/json" };
    try {
      const user = window.GoenFirebase?.auth?.currentUser || window.firebase?.auth?.().currentUser;
      if (user) {
        const idToken = await user.getIdToken();
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
      }
    } catch (_) {}
    return headers;
  }

  function imgElementToCompactDataUrl(imgEl) {
    return new Promise((resolve) => {
      try {
        if (!imgEl || !imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) {
          resolve(null);
          return;
        }
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(imgEl.naturalWidth, imgEl.naturalHeight));
        const w = Math.max(64, Math.round(imgEl.naturalWidth * scale));
        const h = Math.max(64, Math.round(imgEl.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(imgEl, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      } catch (_) {
        resolve(null);
      }
    });
  }

  function collectVisiblePhotoElements() {
    const items = [];
    // 優先1: 「使う店舗写真」(#photos) の画像
    const mainPhotos = Array.from(document.querySelectorAll("#photos img"));
    mainPhotos.forEach((img, idx) => {
      const label = img.alt || img.closest("label")?.textContent?.trim() || `使う写真 #${idx + 1}`;
      items.push({ img, label: label.slice(0, 60), source: "photos" });
    });

    // 優先2: まだ #photos が空なら、手動入力プレビュー または 受け取った制作依頼の写真
    if (items.length === 0) {
      const manualImgs = Array.from(document.querySelectorAll("#manual-photo-previews img"));
      manualImgs.forEach((img, idx) => {
        items.push({ img, label: (img.alt || `アップロード写真 #${idx + 1}`).slice(0, 60), source: "manual" });
      });
    }
    if (items.length === 0) {
      const reqImgs = Array.from(document.querySelectorAll("#received-request-content img"));
      reqImgs.forEach((img, idx) => {
        items.push({ img, label: (img.alt || `依頼写真 #${idx + 1}`).slice(0, 60), source: "received" });
      });
    }
    return items.slice(0, 6);
  }

  function badgeMeta(level) {
    if (level === "safe") {
      return { text: "✅ 安全（使用OK）", bg: "#dcfce7", color: "#166534", border: "#86efac" };
    }
    if (level === "ng") {
      return { text: "🚫 要差し替え（リスク高）", bg: "#fee2e2", color: "#991b1b", border: "#fca5a5" };
    }
    return { text: "⚠️ 要確認（店舗確認推奨）", bg: "#fef3c7", color: "#92400e", border: "#fcd34d" };
  }

  function labelRisk(type, val) {
    if (type === "face") {
      if (val === "clear_third_party") return "🚫 一般客の顔あり";
      if (val === "small_or_owner") return "⚠️ 人物写り込みあり";
      if (val === "none") return "✅ 顔なし";
      return "要目視";
    }
    if (type === "watermark") {
      if (val === "ng") return "🚫 透かし/他社ロゴ/スクショ";
      if (val === "caution") return "⚠️ 文字・装飾多め";
      if (val === "none") return "✅ 透かしなし";
      return "要目視";
    }
    if (type === "stock") {
      if (val === "ng") return "🚫 フリー素材/広告バナー";
      if (val === "caution") return "⚠️ 素材っぽさあり";
      if (val === "none") return "✅ 店舗固有写真";
      return "要目視";
    }
    return val;
  }

  async function runPhotoSafetyCheck(btn, resultBox) {
    const targets = collectVisiblePhotoElements();
    if (targets.length === 0) {
      resultBox.innerHTML = `<div style="padding:10px 12px;background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;color:#92400e;font-size:12.5px;font-weight:700;">⚠️ チェックできる写真がまだ画面に表示されていません。依頼の読み込み、店舗選択、または写真選択後に実行してください。</div>`;
      return;
    }

    btn.disabled = true;
    const origText = btn.textContent;
    btn.textContent = `⏳ AIが写真${targets.length}枚の安全性を判定中…`;
    resultBox.innerHTML = `<div style="padding:10px 12px;background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;color:#1e40af;font-size:12.5px;font-weight:700;">🔍 顔（肖像権）・透かし/他社ロゴ・フリー素材リスク・キャラ二重リスクをAI判定しています…</div>`;

    try {
      const payloadPhotos = [];
      for (let i = 0; i < targets.length; i++) {
        const dataUrl = await imgElementToCompactDataUrl(targets[i].img);
        if (dataUrl) {
          payloadPhotos.push({ index: i, label: targets[i].label, dataUrl });
        }
      }
      if (payloadPhotos.length === 0) {
        throw new Error("写真の画像データを読み取れませんでした（外部ドメイン制限の可能性があります）。");
      }

      const shopName =
        document.getElementById("company-name")?.value ||
        document.getElementById("manual-name")?.value ||
        document.querySelector("#store option:checked")?.textContent ||
        "";

      const headers = await getAuthHeaders();
      const res = await fetch(API_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ shopName, photos: payloadPhotos })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `AI安全性チェックに失敗しました（HTTP ${res.status}）`);
      }

      const counts = data.counts || { safe: 0, caution: 0, ng: 0 };
      const rowsHtml = (data.results || []).map((r) => {
        const bm = badgeMeta(r.risk_level);
        const stars = "★".repeat(r.quality_score || 3) + "☆".repeat(Math.max(0, 5 - (r.quality_score || 3)));
        return `
          <div style="background:#ffffff;border:1.5px solid ${bm.border};border-radius:8px;padding:10px 12px;margin-top:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:5px;">
              <strong style="font-size:13px;color:#0f172a;">#${Number(r.index) + 1} ${esc(r.label)}</strong>
              <span style="font-size:11.5px;font-weight:800;padding:2px 9px;border-radius:999px;background:${bm.bg};color:${bm.color};border:1px solid ${bm.border};">${bm.text}</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11.5px;color:#334155;margin-bottom:5px;">
              <span>${labelRisk("face", r.face_risk)}</span>
              <span>${labelRisk("watermark", r.watermark_risk)}</span>
              <span>${labelRisk("stock", r.stock_risk)}</span>
              ${r.character_duplicate_risk ? `<span style="color:#b91c1c;font-weight:800;">⚠️ キャラ画像混入（合成で二重になる恐れ）</span>` : ""}
              <span>動画向き度: ${stars}</span>
            </div>
            <div style="font-size:12px;color:#1e293b;line-height:1.5;">${esc(r.summary)}</div>
          </div>
        `;
      }).join("");

      resultBox.innerHTML = `
        <div style="padding:10px 12px;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:8px;">
          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:12.5px;font-weight:800;margin-bottom:4px;">
            <span>判定完了（計${(data.results || []).length}枚）：</span>
            <span style="color:#166534;">✅ 安全 ${counts.safe}</span>
            <span style="color:#92400e;">⚠️ 要確認 ${counts.caution}</span>
            <span style="color:#991b1b;">🚫 要差し替え ${counts.ng}</span>
          </div>
          <div style="font-size:11.5px;color:#475569;">※最終的な権利確認は「登録時の承諾チェック」＋「公開前の仮納品承認」で確定してください。</div>
          ${rowsHtml}
        </div>
      `;
    } catch (err) {
      resultBox.innerHTML = `<div style="padding:10px 12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;color:#b91c1c;font-size:12.5px;font-weight:700;">⚠️ ${esc(err?.message || "AI安全性チェックでエラーが発生しました。")}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  function mountSafetyPanel() {
    const photosEl = document.getElementById("photos");
    if (!photosEl || document.getElementById("admin-photo-safety-panel")) return;

    const panel = document.createElement("div");
    panel.id = "admin-photo-safety-panel";
    panel.style.cssText = "margin:12px 0 16px;padding:12px 14px;background:linear-gradient(135deg,#f0fdf4,#eff6ff);border:1.5px solid #10b981;border-radius:10px;box-sizing:border-box;";
    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <div>
          <strong style="font-size:13.5px;color:#065f46;">🛡️ AI写真安全性チェック（顔・透かし・素材・キャラ二重を自動判定）</strong>
          <div style="font-size:11.5px;color:#334155;margin-top:2px;">※Googleマップの一般投稿写真は自動取得しません。店舗提供・公式素材のみを安全チェックします。</div>
        </div>
        <button type="button" id="btn-run-photo-safety" style="background:#059669;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap;">
          🔍 表示中の写真をAI安全チェック
        </button>
      </div>
      <div id="photo-safety-results" style="margin-top:10px;"></div>
    `;

    photosEl.insertAdjacentElement("afterend", panel);

    const btn = document.getElementById("btn-run-photo-safety");
    const resultBox = document.getElementById("photo-safety-results");
    btn?.addEventListener("click", () => runPhotoSafetyCheck(btn, resultBox));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountSafetyPanel);
  } else {
    mountSafetyPanel();
  }
})();
