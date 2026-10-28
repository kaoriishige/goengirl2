// Google Flow 自動動画制作アシスタント (ご縁ガール)
// flow.google.com に注入され、プロンプト入力・矢印送信・承認・720pダウンロードを自動実行する

(function() {
  console.log('[FlowAuto] ご縁ガール Flow自動化スクリプト v2.0 が読み込まれました。');

  if (document.getElementById('flow-auto-panel')) {
    return;
  }

  // 直前にフォーカスされたFlow画面上の入力欄を常時トラッキング
  let lastFocusedInput = null;
  document.addEventListener('focusin', (e) => {
    if (e.target && !isOwnPanelElement(e.target)) {
      if (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.isContentEditable || e.target.getAttribute('role') === 'textbox') {
        lastFocusedInput = e.target;
      }
    }
  }, true);

  // キャラクタープリセット（高精度なGoogle Flow/Veo向けプロンプト）
  const CHARACTERS = {
    'chika': {
      name: '大俵ちか',
      desc: '黄色いパーカーの元気な女の子',
      prompt: '大俵ちか（黄色いパーカーを着た元気な少女）が、笑顔で手を振りながら前を歩いて進む。背景の街並みと自然に馴染み、髪と服が風に揺れている。9:16縦型、高品質、滑らかな二足歩行アニメーション。',
      enPrompt: 'A lively cheerful Japanese anime girl named Chika in a yellow hoodie walks forward toward camera smiling and waving happily. Full body walk cycle, high quality 9:16 vertical animation, smooth movement, beautiful lighting.'
    },
    'tsutsuji': {
      name: '那須乃つつじ',
      desc: 'ピンク髪のお姉さん',
      prompt: '那須乃つつじ（ピンクの長い髪を結んだ優しい女性）が、上品に会釈しながら前へ歩いてくる。全身の動き、背景の光と影が自然に調和している。9:16縦型、高品質、美しいカメラワーク。',
      enPrompt: 'An elegant graceful Japanese anime woman named Tsutsuji with long pink hair walking forward gently smiling and bowing politely toward camera. High quality 9:16 vertical video, cinematic anime style.'
    },
    'milk': {
      name: '狩野みるく',
      desc: '緑髪ツインテールの案内役',
      prompt: '狩野みるく（緑のツインテールの少女）が、元気に両手を振ってお店の前を歩く。全身がしっかり映り、影が地面に落ちている。9:16縦型、スムーズな歩行モーション。',
      enPrompt: 'A cute energetic Japanese anime girl named Milk with green twin-tails waving both hands excitedly while walking forward. High quality 9:16 vertical smooth walk animation, crisp vibrant anime aesthetic.'
    },
    'moo': {
      name: 'モーちゃん',
      desc: '牛の着ぐるみを着たマスコット',
      prompt: 'モーちゃん（白黒の牛の着ぐるみを着た可愛らしいマスコット）が、ぽてぽてと愛嬌たっぷりに歩きながら手を振る。9:16縦型、コミカルで生き生きとした動作。',
      enPrompt: 'A cute lovable mascot character in a black and white cow costume waddling forward joyfully and waving. Full body motion, 9:16 vertical format, charming playful animation.'
    }
  };

  // UIパネルの生成
  const panel = document.createElement('div');
  panel.id = 'flow-auto-panel';
  panel.innerHTML = `
    <div class="panel-header" style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #334155; padding-bottom:8px; margin-bottom:10px;">
      <div class="panel-title" style="font-weight:800; font-size:14px; color:#38bdf8; display:flex; align-items:center; gap:6px;">
        <span>⚡</span> ご縁ガール Flow自動生成
      </div>
      <button class="panel-toggle-btn" id="flow-panel-toggle" title="最小化/展開" style="background:#334155; border:none; color:#fff; border-radius:4px; padding:2px 8px; cursor:pointer;">−</button>
    </div>
    <div class="panel-body">
      <div class="panel-row" style="margin-bottom:8px;">
        <label class="panel-label" style="font-size:11px; color:#94a3b8; display:block; margin-bottom:3px; font-weight:700;">出演キャラクター</label>
        <select class="panel-select" id="flow-char-select" style="width:100%; background:#0f172a; color:#fff; border:1px solid #475569; border-radius:6px; padding:6px; font-size:12px;">
          <option value="chika">大俵ちか（元気・黄色パーカー）</option>
          <option value="tsutsuji">那須乃つつじ（清楚・ピンク髪）</option>
          <option value="milk">狩野みるく（緑髪ツインテール）</option>
          <option value="moo">モーちゃん（牛着ぐるみマスコット）</option>
        </select>
      </div>

      <div class="panel-row" style="margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
          <label class="panel-label" style="font-size:11px; color:#94a3b8; font-weight:700;">生成プロンプト</label>
          <div style="display:flex; gap:6px;">
            <button id="flow-btn-switch-lang" style="background:#1e293b; color:#38bdf8; border:1px solid #38bdf8; border-radius:4px; font-size:10px; padding:1px 6px; cursor:pointer;">英語/日本語切替</button>
            <button id="flow-btn-copy-prompt" style="background:#1e293b; color:#cbd5e1; border:1px solid #475569; border-radius:4px; font-size:10px; padding:1px 6px; cursor:pointer;">📋 コピー</button>
          </div>
        </div>
        <textarea class="panel-textarea" id="flow-prompt-input" rows="3" style="width:100%; background:#0f172a; color:#cbd5e1; border:1px solid #475569; border-radius:6px; padding:6px; font-size:11.5px; box-sizing:border-box; line-height:1.4; resize:vertical;"></textarea>
      </div>

      <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px; margin-bottom:10px;">
        <button id="flow-inject-btn" style="background:#334155; color:#38bdf8; border:1px solid #475569; border-radius:6px; padding:6px; font-size:11px; font-weight:700; cursor:pointer;">
          🎯 入力欄へ即座に注入
        </button>
        <button class="panel-btn-primary" id="flow-start-btn" style="background:linear-gradient(135deg, #7c3aed, #4f46e5); color:#fff; border:none; border-radius:6px; padding:8px; font-size:12px; font-weight:800; cursor:pointer; box-shadow:0 2px 6px rgba(124,58,237,0.4);">
          ▶ 自動生成開始
        </button>
      </div>

      <div class="panel-status" id="flow-status-text" style="font-size:11px; color:#38bdf8; background:#0f172a; border-radius:6px; padding:8px; border:1px solid #334155; line-height:1.4; min-height:28px;">
        <span class="status-badge" style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10b981; margin-right:4px;"></span> 待機中：ボタンを押すと自動実行します
      </div>
    </div>
  `;

  document.body.appendChild(panel);

  const charSelect = document.getElementById('flow-char-select');
  const promptInput = document.getElementById('flow-prompt-input');
  const startBtn = document.getElementById('flow-start-btn');
  const injectBtn = document.getElementById('flow-inject-btn');
  const copyBtn = document.getElementById('flow-btn-copy-prompt');
  const switchLangBtn = document.getElementById('flow-btn-switch-lang');
  const statusText = document.getElementById('flow-status-text');
  const toggleBtn = document.getElementById('flow-panel-toggle');

  let currentLang = 'ja'; // 'ja' | 'en'

  // 初期プロンプト設定
  promptInput.value = CHARACTERS['chika'].prompt;

  function updatePromptFromSelection() {
    const val = charSelect.value;
    if (CHARACTERS[val]) {
      promptInput.value = currentLang === 'en' ? CHARACTERS[val].enPrompt : CHARACTERS[val].prompt;
    }
  }

  charSelect.addEventListener('change', updatePromptFromSelection);

  switchLangBtn.addEventListener('click', () => {
    currentLang = currentLang === 'ja' ? 'en' : 'ja';
    switchLangBtn.textContent = currentLang === 'en' ? '日本語へ' : '英語へ';
    updatePromptFromSelection();
  });

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(promptInput.value.trim());
      setStatus('📋 プロンプトをクリップボードにコピーしました！Ctrl+Vで貼り付け可能です。');
    } catch (_) {
      promptInput.select();
      document.execCommand('copy');
      setStatus('📋 プロンプトをコピーしました！');
    }
  });

  toggleBtn.addEventListener('click', () => {
    panel.classList.toggle('minimized');
    toggleBtn.textContent = panel.classList.contains('minimized') ? '+' : '−';
  });

  function setStatus(msg, isRunning = false) {
    statusText.innerHTML = `<span class="status-badge" style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${isRunning ? '#f59e0b' : '#10b981'}; margin-right:4px;"></span> ${msg}`;
    console.log('[FlowAuto Status]', msg);
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 🛡️ 自身パネル内の要素か判定（自身のtextareaを拾うバグを100%防止）
  function isOwnPanelElement(el) {
    if (!el) return false;
    return Boolean(el.id === 'flow-auto-panel' || el.closest('#flow-auto-panel'));
  }

  // 入力欄を探す関数（自身パネルを確実に除外し、Google Flow画面上の本物の入力欄を探索）
  function findPromptInput() {
    // 0. ユーザーが直前にクリック・フォーカスした入力欄があれば最優先
    if (lastFocusedInput && !isOwnPanelElement(lastFocusedInput) && document.contains(lastFocusedInput)) {
      return lastFocusedInput;
    }

    // 1. Google Flow 画面上のプロンプト入力欄セレクター群
    const candidateSelectors = [
      'textarea[aria-label*="prompt" i]',
      'textarea[placeholder*="prompt" i]',
      'textarea[placeholder*="Describe" i]',
      'textarea[placeholder*="プロンプト" i]',
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"][aria-label*="prompt" i]',
      'div[contenteditable="true"]',
      '[data-placeholder*="prompt" i]',
      '[data-placeholder*="Describe" i]',
      '[data-placeholder*="プロンプト" i]',
      'rich-textarea textarea',
      'textarea'
    ];

    for (const sel of candidateSelectors) {
      const elements = Array.from(document.querySelectorAll(sel));
      for (const el of elements) {
        if (!isOwnPanelElement(el) && el.offsetParent !== null) {
          return el;
        }
      }
    }

    // 2. input[type="text"]
    const inputs = Array.from(document.querySelectorAll('input[type="text"]'));
    for (const inp of inputs) {
      if (!isOwnPanelElement(inp) && inp.offsetParent !== null) {
        return inp;
      }
    }
    return null;
  }

  // 送信矢印ボタンを探す関数
  function findSendButton() {
    const sendSelectors = [
      'button[aria-label*="送信" i]',
      'button[aria-label*="Send" i]',
      'button[aria-label*="Generate" i]',
      'button[aria-label*="生成" i]',
      'button[aria-label*="Submit" i]',
      'button[data-tooltip*="Send" i]',
      'button[data-tooltip*="生成" i]',
      'button[type="submit"]'
    ];
    for (const sel of sendSelectors) {
      const el = document.querySelector(sel);
      if (el && !isOwnPanelElement(el) && el.offsetParent !== null) return el;
    }

    // SVG矢印やアイコンを持つボタン（パネル外かつ画面下部）
    const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
    for (const b of buttons) {
      if (isOwnPanelElement(b) || b.offsetParent === null) continue;
      if (b.querySelector('svg path') || b.querySelector('mat-icon') || b.querySelector('i')) {
        const rect = b.getBoundingClientRect();
        if (rect.bottom > window.innerHeight - 250) {
          return b;
        }
      }
    }
    return null;
  }

  // 「承認」「確定」ボタンを探す関数
  function findApproveButton() {
    const buttons = Array.from(document.querySelectorAll('button, div[role="button"], [role="button"]'));
    for (const b of buttons) {
      if (isOwnPanelElement(b) || b.offsetParent === null) continue;
      const text = b.textContent ? b.textContent.trim() : '';
      if (text.includes('承認') || text.includes('Approve') || text.includes('確定') || text.includes('Accept') || text.includes('Keep')) {
        return b;
      }
    }
    return null;
  }

  // 「720p」「ダウンロード」ボタンを探す関数
  function findDownloadButton() {
    const allElems = Array.from(document.querySelectorAll('button, a, div[role="button"], span'));
    for (const el of allElems) {
      if (isOwnPanelElement(el) || el.offsetParent === null) continue;
      const text = el.textContent ? el.textContent.trim() : '';
      if (text === '720p' || text.includes('720p') || text.includes('ダウンロード') || text.includes('Download')) {
        return el;
      }
    }
    const dlIcon = document.querySelector('button[aria-label*="ダウンロード" i], button[aria-label*="Download" i]');
    if (dlIcon && !isOwnPanelElement(dlIcon) && dlIcon.offsetParent !== null) return dlIcon;

    return null;
  }

  // プロンプトをターゲット要素に確実に注入するヘルパー
  function injectTextToElement(targetInput, text) {
    targetInput.focus();

    if (targetInput.isContentEditable) {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, text);
      targetInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      targetInput.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        targetInput.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
        'value'
      )?.set;

      if (nativeSetter) {
        nativeSetter.call(targetInput, text);
      } else {
        targetInput.value = text;
      }
      targetInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      targetInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // 手動注入ボタン
  injectBtn.addEventListener('click', () => {
    const promptText = promptInput.value.trim();
    const targetInput = findPromptInput();
    if (!targetInput) {
      alert('Flowのプロンプト入力欄が見つかりません。Flowの入力欄を一度マウスでクリックしてから押してください。');
      return;
    }
    injectTextToElement(targetInput, promptText);
    setStatus('🎯 プロンプトをFlow入力欄へ注入しました！矢印ボタンまたはEnterで生成できます。');
  });

  // メイン自動生成シーケンス
  async function runAutoSequence() {
    const promptText = promptInput.value.trim();
    if (!promptText) {
      alert('プロンプトを入力してください。');
      return;
    }

    startBtn.disabled = true;
    startBtn.style.opacity = '0.6';

    try {
      setStatus('🔍 Flowのプロンプト入力欄を検索中...', true);
      await sleep(600);

      const targetInput = findPromptInput();
      if (!targetInput) {
        throw new Error('Flowの入力欄が見つかりませんでした。画面下の入力枠を一度クリックしてから再試行してください。');
      }

      setStatus('✍️ プロンプトをFlowへ注入中...', true);
      injectTextToElement(targetInput, promptText);
      await sleep(1000);

      // 送信ボタンの探索とクリック
      setStatus('🚀 生成矢印ボタンを検索中...', true);
      const sendBtn = findSendButton();
      if (sendBtn) {
        sendBtn.click();
        setStatus('🚀 生成ボタンをクリックしました！AI生成中...', true);
      } else {
        targetInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        setStatus('🚀 Enterキーを送信しました！AI生成中...', true);
      }

      // 「承認」ボタンの出現待機（最大5分）
      setStatus('⏳ AI生成中...「承認」ボタンの出現を待機しています（1〜2分）', true);
      let approved = false;
      const startTime = Date.now();

      while (Date.now() - startTime < 300000) {
        const approveBtn = findApproveButton();
        if (approveBtn) {
          await sleep(1500);
          approveBtn.click();
          setStatus('✨「承認」ボタンをクリックしました！最終動画を待機中...', true);
          approved = true;
          break;
        }
        await sleep(3000);
      }

      // 「720p」ダウンロードボタン待機（最大3分）
      setStatus('📥 完成動画のダウンロード（720p）ボタンを待機中...', true);
      let downloaded = false;
      const dlStartTime = Date.now();

      while (Date.now() - dlStartTime < 180000) {
        const dlBtn = findDownloadButton();
        if (dlBtn) {
          await sleep(1500);
          dlBtn.click();
          setStatus('🎉 720p動画のダウンロードを開始しました！自動パッケージング監視が処理します。', false);
          downloaded = true;
          break;
        }
        await sleep(3000);
      }

      if (!downloaded) {
        setStatus('ダウンロードボタンが見つからない場合、動画上のメニュー（︙）から720p保存してください。', false);
      }

    } catch (err) {
      console.error('[FlowAuto Error]', err);
      setStatus(`⚠️ ${err.message}`, false);
    } finally {
      startBtn.disabled = false;
      startBtn.style.opacity = '1';
    }
  }

  startBtn.addEventListener('click', () => runAutoSequence());

  // === スタジオ連携: ローカルブリッジサーバーからの自動指令受信ループ ===
  const BRIDGE_URL = 'http://localhost:50055';
  let isBridgeRunning = false;

  async function pollBridgeServer() {
    if (isBridgeRunning) return;
    try {
      const res = await fetch(`${BRIDGE_URL}/api/flow/next-task`);
      if (!res.ok) return;
      const data = await res.json();

      if (data.hasTask) {
        isBridgeRunning = true;
        console.log(`[FlowAuto] スタジオからの制作指令を受信: シーン ${data.sceneIndex}/${data.totalScenes}`);
        setStatus(`🤖 スタジオ指令受信: シーン${data.sceneIndex}/${data.totalScenes} を自動生成中...`, true);

        promptInput.value = data.prompt;
        await runAutoSequence();

        await fetch(`${BRIDGE_URL}/api/flow/report-download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jobId: data.jobId, sceneIndex: data.sceneIndex })
        });

        setStatus(`✅ シーン${data.sceneIndex}完了！次のシーンへ進みます...`, true);
        await sleep(5000);
        isBridgeRunning = false;
      }
    } catch (_) {}
  }

  setInterval(pollBridgeServer, 4000);

})();
