/**
 * Google Flow 自動化スキャナー＆自動実行スニペット
 * 
 * ユーザーの手順を完全に自動化するための要素検証スクリプト:
 * 1. ＋ボタン (画像指定)
 * 2. 中央下のプロンプト入力欄
 * 3. 矢印ボタン (生成スタート)
 * 4. 承認ボタン
 * 5. 720pダウンロードボタン
 */

(function scanGoogleFlowUI() {
  console.log("==================================================");
  console.log("🔍 Google Flow 画面要素スキャンを開始します...");
  console.log("==================================================");

  // 1. プロンプト入力欄 (textarea または contenteditable)
  const inputs = Array.from(document.querySelectorAll('textarea, input[type="text"], [contenteditable="true"]'));
  const promptInput = inputs.find(el => {
    const rect = el.getBoundingClientRect();
    // 画面中央下部 (top > window.innerHeight * 0.5)
    return rect.top > window.innerHeight * 0.4 && rect.width > 200;
  }) || inputs[inputs.length - 1];

  console.log("1. プロンプト入力欄:", promptInput ? "✅ 発見" : "❌ 未検出", promptInput);

  // 2. ＋ボタン (画像の指定)
  const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
  const plusBtn = buttons.find(b => {
    const txt = b.textContent || "";
    const aria = b.getAttribute("aria-label") || "";
    return txt.includes("+") || txt.includes("＋") || aria.includes("Add") || aria.includes("追加") || aria.includes("Upload") || aria.includes("Image");
  });
  console.log("2. ＋ボタン (画像指定):", plusBtn ? "✅ 発見" : "⚠️ 要確認", plusBtn);

  // 3. 矢印ボタン (送信/生成スタート)
  const arrowBtn = buttons.find(b => {
    const txt = b.textContent || "";
    const aria = b.getAttribute("aria-label") || "";
    const hasSvg = b.querySelector("svg");
    return aria.includes("Generate") || aria.includes("生成") || aria.includes("Send") || aria.includes("送信") || (hasSvg && b.getBoundingClientRect().top > window.innerHeight * 0.5);
  });
  console.log("3. 矢印ボタン (生成スタート):", arrowBtn ? "✅ 発見" : "⚠️ 要確認", arrowBtn);

  // 4. 承認ボタン (Approve / Confirm)
  const approveBtn = buttons.find(b => {
    const txt = b.textContent || "";
    const aria = b.getAttribute("aria-label") || "";
    return txt.includes("承認") || txt.includes("Approve") || txt.includes("Accept") || txt.includes("Confirm") || aria.includes("Approve");
  });
  console.log("4. 承認ボタン:", approveBtn ? "✅ 発見" : "ℹ️ (生成後に出現)", approveBtn);

  // 5. ダウンロードボタン
  const dlBtn = buttons.find(b => {
    const txt = b.textContent || "";
    const aria = b.getAttribute("aria-label") || "";
    return txt.includes("720") || txt.includes("ダウンロード") || txt.includes("Download") || aria.includes("Download");
  });
  console.log("5. ダウンロードボタン (720p):", dlBtn ? "✅ 発見" : "ℹ️ (完成後に出現)", dlBtn);

  console.log("==================================================");
  console.log("🎉 スキャン完了。上記が検出された要素です。");
  console.log("==================================================");

  return {
    promptInput,
    plusBtn,
    arrowBtn,
    approveBtn,
    dlBtn
  };
})();
