// Google Flow 自動動画制作アシスタント (ご縁ガール)
// flow.google.com に注入され、プロンプト入力・矢印送信・承認・720pダウンロードを自動実行する

(function() {
  console.log('[FlowAuto] ご縁ガール Flow自動化スクリプトが読み込まれました。');

  if (document.getElementById('flow-auto-panel')) {
    return;
  }

  // キャラクタープリセット
  const CHARACTERS = {
    'chika': {
      name: '大俵ちか',
      desc: '黄色いパーカーの元気な女の子',
      prompt: '大俵ちか（黄色いパーカーを着た元気な少女）が、笑顔で手を振りながら前を歩いて進む。背景の街並みと自然に馴染み、髪と服が風に揺れている。9:16縦型、高品質、滑らかな二足歩行アニメーション。'
    },
    'tsutsuji': {
      name: '那須乃つつじ',
      desc: 'ピンク髪のお姉さん',
      prompt: '那須乃つつじ（ピンクの長い髪を結んだ優しい女性）が、上品に会釈しながら前へ歩いてくる。全身の動き、背景の光と影が自然に調和している。9:16縦型、高品質、美しいカメラワーク。'
    },
    'milk': {
      name: '狩野みるく',
      desc: '緑髪ツインテールの案内役',
      prompt: '狩野みるく（緑のツインテールの少女）が、元気に両手を振ってお店の前を歩く。全身がしっかり映り、影が地面に落ちている。9:16縦型、スムーズな歩行モーション。'
    },
    'moo': {
      name: 'モーちゃん',
      desc: '牛の着ぐるみを着たマスコット',
      prompt: 'モーちゃん（白黒の牛の着ぐるみを着た可愛らしいマスコット）が、ぽてぽてと愛嬌たっぷりに歩きながら手を振る。9:16縦型、コミカルで生き生きとした動作。'
    }
  };

  // UIパネルの生成
  const panel = document.createElement('div');
  panel.id = 'flow-auto-panel';
  panel.innerHTML = `
    <div class="panel-header">
      <div class="panel-title">
        <span>⚡</span> ご縁ガール Flow自動生成
      </div>
      <button class="panel-toggle-btn" id="flow-panel-toggle" title="最小化/展開">−</button>
    </div>
    <div class="panel-body">
      <div class="panel-row">
        <label class="panel-label">出演キャラクター</label>
        <select class="panel-select" id="flow-char-select">
          <option value="chika">大俵ちか（元気・黄色パーカー）</option>
          <option value="tsutsuji">那須乃つつじ（清楚・ピンク髪）</option>
          <option value="milk">狩野みるく（緑髪ツインテール）</option>
          <option value="moo">モーちゃん（牛着ぐるみマスコット）</option>
        </select>
      </div>
      <div class="panel-row">
        <label class="panel-label">生成プロンプト</label>
        <textarea class="panel-textarea" id="flow-prompt-input" rows="3"></textarea>
      </div>
      <button class="panel-btn-primary" id="flow-start-btn">
        <span>▶</span> 自動生成＆ダウンロード開始
      </button>
      <div class="panel-status" id="flow-status-text">
        <span class="status-badge"></span> 待機中：ボタンを押すと自動実行します
      </div>
    </div>
  `;

  document.body.appendChild(panel);

  const charSelect = document.getElementById('flow-char-select');
  const promptInput = document.getElementById('flow-prompt-input');
  const startBtn = document.getElementById('flow-start-btn');
  const statusText = document.getElementById('flow-status-text');
  const toggleBtn = document.getElementById('flow-panel-toggle');

  // 初期プロンプト設定
  promptInput.value = CHARACTERS['chika'].prompt;

  charSelect.addEventListener('change', () => {
    const val = charSelect.value;
    if (CHARACTERS[val]) {
      promptInput.value = CHARACTERS[val].prompt;
    }
  });

  toggleBtn.addEventListener('click', () => {
    panel.classList.toggle('minimized');
    toggleBtn.textContent = panel.classList.contains('minimized') ? '+' : '−';
  });

  function setStatus(msg, isRunning = false) {
    statusText.innerHTML = `<span class="status-badge ${isRunning ? 'running' : ''}"></span> ${msg}`;
    console.log('[FlowAuto Status]', msg);
  }

  // 汎用待機関数
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // 入力欄を探す関数（複数の手がかりを探索）
  function findPromptInput() {
    // 1. textarea
    const textareas = Array.from(document.querySelectorAll('textarea'));
    for (const t of textareas) {
      if (t.offsetParent !== null) return t;
    }

    // 2. contenteditable要素
    const editables = Array.from(document.querySelectorAll('[contenteditable="true"]'));
    for (const e of editables) {
      if (e.offsetParent !== null) return e;
    }

    // 3. 一般的なinput[type=text]
    const inputs = Array.from(document.querySelectorAll('input[type="text"]'));
    for (const inp of inputs) {
      if (inp.placeholder && (inp.placeholder.includes('プロンプト') || inp.placeholder.includes('prompt') || inp.placeholder.includes('Describe'))) {
        return inp;
      }
    }
    return null;
  }

  // 送信矢印ボタンを探す関数
  function findSendButton() {
    // 1. aria-label
    const sendAria = document.querySelector('button[aria-label*="送信"], button[aria-label*="Send"], button[aria-label*="Generate"], button[aria-label*="生成"]');
    if (sendAria) return sendAria;

    // 2. SVGの矢印アイコンを持つボタン
    const buttons = Array.from(document.querySelectorAll('button'));
    for (const b of buttons) {
      if (b.querySelector('svg path') && b.offsetParent !== null) {
        // 下部バー付近にあるボタン
        const rect = b.getBoundingClientRect();
        if (rect.bottom > window.innerHeight - 200) {
          return b;
        }
      }
    }
    return null;
  }

  // 「承認」ボタンを探す関数
  function findApproveButton() {
    const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
    for (const b of buttons) {
      const text = b.textContent ? b.textContent.trim() : '';
      if (text.includes('承認') || text.includes('Approve') || text.includes('確定') || text.includes('Accept')) {
        if (b.offsetParent !== null) return b;
      }
    }
    return null;
  }

  // 「720p」またはダウンロードボタンを探す関数
  function findDownloadButton() {
    // 1. "720p" を含むボタン
    const allElems = Array.from(document.querySelectorAll('button, a, div[role="button"], span'));
    for (const el of allElems) {
      const text = el.textContent ? el.textContent.trim() : '';
      if (text === '720p' || text.includes('720p') || text.includes('ダウンロード') || text.includes('Download')) {
        if (el.offsetParent !== null) return el;
      }
    }
    // 2. download属性またはアイコン
    const dlIcon = document.querySelector('button[aria-label*="ダウンロード"], button[aria-label*="Download"]');
    if (dlIcon) return dlIcon;

    return null;
  }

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
      setStatus('プロンプト入力欄を検索中...', true);
      await sleep(1000);

      const targetInput = findPromptInput();
      if (!targetInput) {
        throw new Error('プロンプト入力欄が見つかりませんでした。中央下の入力欄をクリックしてから再試行してください。');
      }

      targetInput.focus();
      if (targetInput.tagName === 'TEXTAREA' || targetInput.tagName === 'INPUT') {
        targetInput.value = promptText;
        targetInput.dispatchEvent(new Event('input', { bubbles: true }));
        targetInput.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (targetInput.isContentEditable) {
        targetInput.innerText = promptText;
        targetInput.dispatchEvent(new InputEvent('input', { bubbles: true }));
      }

      setStatus('プロンプトを注入しました。矢印ボタンを検索中...', true);
      await sleep(1000);

      const sendBtn = findSendButton();
      if (sendBtn) {
        sendBtn.click();
        setStatus('生成矢印ボタンをクリックしました！AI生成中...', true);
      } else {
        // Enterキーをエミュレート
        targetInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        setStatus('Enterキーを送信しました。AI生成中...', true);
      }

      // 「承認」ボタンの出現を待機（最大5分）
      setStatus('AI生成中...「承認」ボタンの出現を待機しています（1〜2分）', true);
      let approved = false;
      const startTime = Date.now();

      while (Date.now() - startTime < 300000) {
        const approveBtn = findApproveButton();
        if (approveBtn) {
          await sleep(1500);
          approveBtn.click();
          setStatus('「承認」ボタンをクリックしました！動画の最終レンダリング中...', true);
          approved = true;
          break;
        }
        await sleep(3000);
      }

      if (!approved) {
        setStatus('承認ボタンが見つかりませんでした。画面を確認してください。', false);
      }

      // 「720p」ダウンロードボタンの待機（最大3分）
      setStatus('完成動画のダウンロードリンク（720p）を待機中...', true);
      let downloaded = false;
      const dlStartTime = Date.now();

      while (Date.now() - dlStartTime < 180000) {
        const dlBtn = findDownloadButton();
        if (dlBtn) {
          await sleep(1500);
          dlBtn.click();
          setStatus('🎉 720pダウンロードを実行しました！自動パッケージング監視が処理します。', false);
          downloaded = true;
          break;
        }
        await sleep(3000);
      }

      if (!downloaded) {
        setStatus('ダウンロードボタンが見つかりませんでした。動画プレイヤーの右クリックまたはメニューから保存してください。', false);
      }

    } catch (err) {
      console.error('[FlowAuto Error]', err);
      setStatus(`エラー: ${err.message}`, false);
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

        // プロンプト注入と実行
        promptInput.value = data.prompt;
        await runAutoSequence();

        // 完了報告
        await fetch(`${BRIDGE_URL}/api/flow/report-download`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jobId: data.jobId, sceneIndex: data.sceneIndex })
        });

        setStatus(`✅ シーン${data.sceneIndex}完了！次のシーンへ進みます...`, true);
        await sleep(5000); // ダウンロード完了とFlowの画面安定待ち
        isBridgeRunning = false;
      }
    } catch (e) {
      // ブリッジサーバー未起動時は通常待機
    }
  }

  // 4秒ごとにスタジオからの指示を自動チェック
  setInterval(pollBridgeServer, 4000);

})();

