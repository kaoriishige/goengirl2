(() => {
  const STORAGE_KEY = "goen_manual_single_video_v1";

  const STEPS = [
    { id: 1, title: "1. 動画生成登録データを見る", desc: "今回作る1本の動画について、対象店舗のデータ（店名・エリア・特徴・公式URL・写真）を確認します。" },
    { id: 2, title: "2. 動画台本を作成", desc: "1本の動画（4〜5場面）のセリフと構成を作成します。自動下書きボタンでたたき台を作れます。" },
    { id: 3, title: "3. 台本に合わせた画像を4〜5枚抽出", desc: "台本の各場面（シーン1〜5）に使う店舗写真を4〜5枚選びます。" },
    { id: 4, title: "4. 背景画像とキャラクター画像を合体", desc: "出演キャラクターを選び、選んだ4〜5枚の店舗画像と合成します。" },
    { id: 5, title: "5. MiniMax H3 Max Turbo・768p", desc: "合成画像をもとにMiniMax H3 Max Turbo (768p) で映像化します。生成したMP4をここで読み込みます。" },
    { id: 6, title: "6. 動画を合体して、1本の動画にする", desc: "作成した各シーンの映像を1本の動画につなぎ合わせます（合体済みMP4の直接読込もできます）。" },
    { id: 7, title: "7. テロップを入れる", desc: "動画に表示するテロップ（字幕）の内容・文字サイズ・位置を設定します。" },
    { id: 8, title: "8. 2秒のサムネイルを作って合体", desc: "冒頭2秒で視聴者の興味を最も引くキャッチコピー・サムネイルを設定します。" },
    { id: 9, title: "9. BGMを入れる", desc: "動画の雰囲気に合うBGMと音量バランスを設定します。" },
    { id: 10, title: "10. 音声を入れる", desc: "キャラクター音声（VOICEVOX / ElevenLabs）とセリフを設定します。" },
    { id: 11, title: "11. キャプション生成", desc: "SNS（Instagram / TikTok / YouTube Shorts）のAIにピックアップされやすい投稿文を作成します。" },
    { id: 12, title: "12. ハッシュタグを書く", desc: "店舗名・ご縁ガール・動画の内容に合わせたハッシュタグを作成します。" },
    { id: 13, title: "13. サンプル表示・確認のため動画を送る", desc: "完成した1本のサンプル動画を表示し、参加企業・店舗／紹介企業・店舗へ確認依頼を送ります。" },
    { id: 14, title: "14. 承認されたら本納品（修正対応）", desc: "修正があれば修正して再サンプル送付、承認がそろったら本納品を確定します。" }
  ];

  const CHARACTERS = [
    { id: "karino-milk", name: "狩野みるく", img: "../assets/karino-milk.png" },
    { id: "nasuno-tsutsuji", name: "那須乃つつじ", img: "../assets/nasuno-tsutsuji.png" },
    { id: "otawara-chika", name: "大俵ちか", img: "../assets/otawara-chika.png" },
    { id: "nasuyama-chiharu", name: "那須山 千春", img: "" }
  ];

  function createDefaultState() {
    return {
      currentStep: 1,
      completedSteps: [],
      sourceKey: "",
      videoKind: "neighbor",
      storeName: "",
      area: "",
      category: "",
      officialUrl: "",
      features: "",
      wish: "",
      characterId: "karino-milk",
      hookText: "",
      hookImageUrl: "",
      scenes: [
        { title: "シーン1：外観・お店紹介", speech: "", imageUrl: "", clipUrl: "" },
        { title: "シーン2：看板メニュー・サービス", speech: "", imageUrl: "", clipUrl: "" },
        { title: "シーン3：こだわり・体験", speech: "", imageUrl: "", clipUrl: "" },
        { title: "シーン4：おすすめポイント", speech: "", imageUrl: "", clipUrl: "" },
        { title: "シーン5：来店案内・締め", speech: "", imageUrl: "", clipUrl: "" }
      ],
      transitionType: "fade",
      detailLock: "",
      telopPosition: "bottom",
      telopSize: "medium",
      bgmType: "bright-acoustic",
      bgmVolume: "25",
      voiceEngine: "voicevox",
      caption: "",
      hashtags: "",
      finalVideoUrl: "",
      sampleSentPartner: false,
      sampleSentSpot: false,
      revisionMemo: "",
      deliveryStatus: "制作中"
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...createDefaultState(), ...parsed };
      }
    } catch {}
    return createDefaultState();
  }

  let state = loadState();
  let registeredSources = [];
  let previewTimer = null;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    const ind = document.getElementById("save-indicator");
    if (ind) ind.textContent = "自動保存済み (" + new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" }) + ")";
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function collectLocalSources() {
    const list = [];
    const seen = new Set();
    const pushItem = (key, badge, name, area, category, officialUrl, features, wish, photos) => {
      if (!name || seen.has(key)) return;
      seen.add(key);
      list.push({ key, badge, name, area: area || "", category: category || "", officialUrl: officialUrl || "", features: features || "", wish: wish || "", photos: Array.isArray(photos) ? photos.filter(Boolean) : [] });
    };

    try {
      const spots = JSON.parse(localStorage.getItem("goen_network_spots_v1") || "[]");
      if (Array.isArray(spots)) {
        spots.forEach((s, i) => {
          const photos = [];
          if (Array.isArray(s.photos)) s.photos.forEach(p => photos.push(typeof p === "string" ? p : p?.url || p?.dataUrl));
          if (s.photoUrl) photos.push(s.photoUrl);
          pushItem("spot_" + (s.id || i), "紹介店", s.name || s.storeName, s.area || s.address, s.category, s.officialUrl || s.url, s.prText || s.description, s.videoPlan || s.wish, photos);
        });
      }
    } catch {}

    try {
      const reqs = JSON.parse(localStorage.getItem("goen_partner_video_requests_v1") || "[]");
      if (Array.isArray(reqs)) {
        reqs.forEach((r, i) => {
          const photos = [];
          if (Array.isArray(r.photos)) r.photos.forEach(p => photos.push(typeof p === "string" ? p : p?.url || p?.dataUrl));
          pushItem("req_" + (r.id || i), "制作依頼", r.spotName || r.companyName || r.storeName, r.area, r.category, r.officialUrl, r.features, r.wish || r.memo, photos);
        });
      }
    } catch {}

    return list;
  }

  async function loadFirestoreSources() {
    try {
      if (!window.firebase || !firebase.firestore) return;
      const db = firebase.firestore();
      const snap = await db.collection("shared_network_spots").doc("master").get();
      if (snap.exists) {
        const data = snap.data() || {};
        const spots = Array.isArray(data.spots) ? data.spots : [];
        spots.forEach((s, i) => {
          const key = "fs_" + (s.id || i);
          if (registeredSources.some(x => x.key === key)) return;
          const photos = [];
          if (Array.isArray(s.photos)) s.photos.forEach(p => photos.push(typeof p === "string" ? p : p?.url || p?.dataUrl));
          if (s.photoUrl) photos.push(s.photoUrl);
          if (s.name || s.storeName) {
            registeredSources.push({
              key,
              badge: "クラウド登録店",
              name: s.name || s.storeName,
              area: s.area || s.address || "",
              category: s.category || "",
              officialUrl: s.officialUrl || s.website || "",
              features: s.prText || s.description || "",
              wish: s.videoPlan || s.wish || "",
              photos: photos.filter(Boolean)
            });
          }
        });
        if (state.currentStep === 1) renderStepBody();
      }
    } catch {}
  }

  function renderNav() {
    const nav = document.getElementById("step-nav");
    const label = document.getElementById("progress-label");
    if (!nav) return;
    if (label) label.textContent = `${state.currentStep} / ${STEPS.length}`;
    nav.innerHTML = STEPS.map(s => {
      const isActive = s.id === state.currentStep;
      const isDone = state.completedSteps.includes(s.id);
      return `
        <li class="step-item">
          <button type="button" class="${isActive ? "active" : ""} ${isDone ? "done" : ""}" data-step="${s.id}">
            <span class="step-num">${isDone ? "✓" : s.id}</span>
            <span>${esc(s.title.replace(/^\d+\.\s*/, ""))}</span>
          </button>
        </li>
      `;
    }).join("");

    nav.querySelectorAll("button[data-step]").forEach(btn => {
      btn.addEventListener("click", () => {
        state.currentStep = Number(btn.dataset.step);
        saveState();
        renderAll();
      });
    });
  }

  function renderSummary() {
    const badge = document.getElementById("current-target-badge");
    const storeEl = document.getElementById("summary-store");
    const kindEl = document.getElementById("summary-kind");
    const charEl = document.getElementById("summary-char");
    const videoEl = document.getElementById("summary-video-state");
    const pill = document.getElementById("delivery-status-pill");

    const storeText = state.storeName || "未選択（工程1で入力）";
    if (badge) badge.textContent = `対象店舗：${storeText}`;
    if (storeEl) storeEl.textContent = storeText;
    if (kindEl) kindEl.textContent = state.videoKind === "self" ? "自店動画（参加企業へ送付）" : "他店紹介動画（参加企業＋紹介店へ送付）";
    const ch = CHARACTERS.find(c => c.id === state.characterId);
    if (charEl) charEl.textContent = ch ? ch.name : state.characterId;
    if (videoEl) videoEl.textContent = state.finalVideoUrl ? "MP4セット済み" : "未セット（スライド試写）";
    if (pill) {
      pill.textContent = state.deliveryStatus;
      pill.className = "status-pill" + (state.deliveryStatus === "本納品完了" ? " ok" : "");
    }

    const vid = document.getElementById("preview-video");
    const canvas = document.getElementById("preview-canvas");
    if (vid && canvas) {
      if (state.finalVideoUrl) {
        if (vid.getAttribute("src") !== state.finalVideoUrl) vid.src = state.finalVideoUrl;
        vid.style.display = "block";
        canvas.style.display = "none";
      } else {
        vid.style.display = "none";
        canvas.style.display = "block";
        drawPreviewFrame(0);
      }
    }
  }

  function drawPreviewFrame(sceneIdx) {
    const canvas = document.getElementById("preview-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, h);

    const isHook = sceneIdx === -1;
    const sc = state.scenes[Math.max(0, sceneIdx)] || state.scenes[0];
    const imgSrc = isHook ? (state.hookImageUrl || sc.imageUrl) : sc.imageUrl;

    const drawOverlay = () => {
      const grad = ctx.createLinearGradient(0, h * 0.55, 0, h);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(0,0,0,0.82)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "rgba(37,99,235,0.9)";
      ctx.fillRect(20, 22, 200, 32);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 16px sans-serif";
      ctx.fillText(isHook ? "冒頭2秒サムネイル" : `シーン ${Math.max(0, sceneIdx) + 1}`, 32, 44);

      const text = isHook ? (state.hookText || state.storeName || "ご縁ガール紹介動画") : (sc.speech || sc.title);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 24px sans-serif";
      const words = String(text || "").match(/.{1,16}/g) || [""];
      words.slice(0, 4).forEach((line, i) => {
        ctx.fillText(line, 28, h - 140 + i * 32);
      });
    };

    if (imgSrc) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        ctx.drawImage(img, 0, 0, w, h);
        drawOverlay();
      };
      img.onerror = drawOverlay;
      img.src = imgSrc;
    } else {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(24, 120, w - 48, h - 260);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "18px sans-serif";
      ctx.fillText("画像未選択", w / 2 - 45, h / 2);
      drawOverlay();
    }
  }

  function autoGenerateScript() {
    const name = state.storeName || "素敵なお店";
    const feat = state.features || "こだわりのお料理と温かいおもてなし";
    state.hookText = `${name}の魅力を2秒でチェック！`;
    state.scenes = [
      { ...state.scenes[0], speech: `こんにちは！今日は「${name}」にやってきました！` },
      { ...state.scenes[1], speech: `${feat}が大人気のお店なんです！` },
      { ...state.scenes[2], speech: `店内の雰囲気もとっても素敵で、初めてでも入りやすいですよ！` },
      { ...state.scenes[3], speech: `お友達やご家族との思い出づくりにもぴったり！` },
      { ...state.scenes[4], speech: `みんなもぜひ「${name}」へ遊びにきてね！` }
    ];
    saveState();
    renderStepBody();
    renderSummary();
  }

  function autoGenerateCaptionAndTags() {
    const name = state.storeName || "ご紹介店舗";
    const area = state.area ? `${state.area}の` : "";
    const feat = state.features || "おすすめの魅力がたっぷり";
    state.caption = `✨ ${area}「${name}」をご紹介！\n${feat}\n\n気になった方は保存してぜひ行ってみてくださいね！\n▼ 詳しくはプロフィール・ご縁マップからチェック！`;
    const cleanName = name.replace(/[\s　]+/g, "");
    const cleanArea = (state.area || "栃木").replace(/[\s　]+/g, "");
    state.hashtags = `#ご縁ガール #${cleanName} #${cleanArea} #地域活性化 #おすすめスポット #ショート動画`;
    saveState();
    renderStepBody();
  }

  function bindFileReader(input, cb) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (file.type.startsWith("video/")) {
      cb(URL.createObjectURL(file), file.name);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => cb(String(reader.result || ""), file.name);
    reader.readAsDataURL(file);
  }

  function buildMiniMaxPrompt(sc) {
    const lockNote = state.detailLock ? ` Strictly preserve exact details: ${state.detailLock}.` : "";
    return [
      `Vertical 9:16, MiniMax H3 Max Turbo, ${sc.title}.`,
      `Camera strictly locked with zero zoom, pan, or tilt. Keep torso steady.`,
      `Preserve all printed text, Japanese kanji/kana lettering, logos, lapel pins, badges, necklaces, and clothing patterns completely sharp, legible, and unchanged without morphing or rewriting.${lockNote}`,
      `Only natural facial expression, blinking, subtle hand gesture, and lip articulation for speech: "${sc.speech || ""}".`,
      `Silent soundtrack requested; VOICEVOX/ElevenLabs narration is added separately in Step 10.`
    ].join(" ");
  }

  function renderStepBody() {
    const step = STEPS.find(s => s.id === state.currentStep) || STEPS[0];
    const body = document.getElementById("step-body");
    if (!body) return;

    const headHtml = `
      <span class="step-badge">工程 ${step.id} / 14</span>
      <h2 class="step-title">${esc(step.title)}</h2>
      <p class="step-desc">${esc(step.desc)}</p>
    `;

    let inner = "";
    switch (step.id) {
      case 1:
        inner = `
          <div class="field">
            <label>登録済み店舗から選ぶ（任意）</label>
            <select id="f-source">
              <option value="">-- 下に手動で入力する --</option>
              ${registeredSources.map(s => `<option value="${esc(s.key)}" ${state.sourceKey === s.key ? "selected" : ""}>[${esc(s.badge)}] ${esc(s.name)} ${s.area ? `(${esc(s.area)})` : ""}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>動画の種類</label>
            <select id="f-kind">
              <option value="neighbor" ${state.videoKind === "neighbor" ? "selected" : ""}>他店紹介動画（参加企業＋紹介企業の両方へ送付）</option>
              <option value="self" ${state.videoKind === "self" ? "selected" : ""}>自店動画（参加企業へ送付）</option>
            </select>
          </div>
          <div class="field"><label>店舗・企業名</label><input type="text" id="f-store" value="${esc(state.storeName)}" placeholder="例：さんちょくしょくどう"></div>
          <div class="field"><label>エリア・住所</label><input type="text" id="f-area" value="${esc(state.area)}" placeholder="例：那須塩原市"></div>
          <div class="field"><label>公式URL・SNS</label><input type="url" id="f-url" value="${esc(state.officialUrl)}" placeholder="https://..."></div>
          <div class="field"><label>お店の特徴・PRポイント</label><textarea id="f-features" rows="3" placeholder="動画で伝えたい特徴">${esc(state.features)}</textarea></div>
          <div class="field"><label>制作要望メモ</label><textarea id="f-wish" rows="2" placeholder="要望があれば入力">${esc(state.wish)}</textarea></div>
        `;
        break;

      case 2:
        inner = `
          <div style="margin-bottom:12px;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-auto-script">✨ 登録データから台本を自動作成</button>
          </div>
          ${state.scenes.map((sc, i) => `
            <div class="scene-card">
              <div class="scene-card-head"><span>シーン ${i + 1}</span></div>
              <div class="field"><label>場面タイトル</label><input type="text" data-scene-title="${i}" value="${esc(sc.title)}"></div>
              <div class="field" style="margin-bottom:0;"><label>セリフ・ナレーション</label><textarea rows="2" data-scene-speech="${i}">${esc(sc.speech)}</textarea></div>
            </div>
          `).join("")}
        `;
        break;

      case 3: {
        const srcObj = registeredSources.find(s => s.key === state.sourceKey);
        const stockPhotos = srcObj ? srcObj.photos : [];
        inner = `
          <div class="hint-box">台本のシーン1〜5に合わせて、画像を1枚ずつセットします（PCからアップロードもできます）。</div>
          ${stockPhotos.length ? `
            <div style="margin-bottom:14px;">
              <strong style="font-size:12.5px;">登録済み写真（クリックすると空いているシーンに順番に入ります）：</strong>
              <div class="thumb-grid">
                ${stockPhotos.map((p, idx) => `<div class="thumb-box"><img src="${esc(p)}" alt="photo${idx}"><button type="button" class="btn btn-sm" data-pick-photo="${esc(p)}">シーンに使う</button></div>`).join("")}
              </div>
            </div>
          ` : ""}
          ${state.scenes.map((sc, i) => `
            <div class="scene-card">
              <div class="scene-card-head"><span>シーン ${i + 1}：${esc(sc.title)}</span></div>
              <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
                ${sc.imageUrl ? `<img src="${esc(sc.imageUrl)}" style="width:72px; height:72px; object-fit:cover; border-radius:6px; border:1px solid #cbd5e1;">` : `<span style="font-size:12px; color:#64748b;">画像未設定</span>`}
                <input type="file" accept="image/*" data-scene-img-file="${i}">
              </div>
            </div>
          `).join("")}
        `;
        break;
      }

      case 4:
        inner = `
          <div class="field">
            <label>出演キャラクターを1人選ぶ</label>
            <select id="f-char">
              ${CHARACTERS.map(c => `<option value="${esc(c.id)}" ${state.characterId === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
            </select>
          </div>
          <div class="hint-box">右側の「制作中の動画」で、選んだ背景画像とキャラクター構成のプレビューを確認できます。</div>
          <div class="thumb-grid">
            ${state.scenes.map((sc, i) => `
              <div class="thumb-box">
                ${sc.imageUrl ? `<img src="${esc(sc.imageUrl)}">` : `<div style="height:100px;display:flex;align-items:center;justify-content:center;background:#e2e8f0;border-radius:6px;margin-bottom:4px;">未設定</div>`}
                <div>シーン${i + 1}＋${esc((CHARACTERS.find(c => c.id === state.characterId) || {}).name || "")}</div>
              </div>
            `).join("")}
          </div>
        `;
        break;

      case 5:
        inner = `
          <div class="hint-box">
            <strong>文字・バッジ崩れ防止＆音声ズレ防止ルール：</strong><br>
            1) カメラ固定・胴体固定にして、文字やバッジの崩れを防ぎます。<br>
            2) MiniMaxは無音（Silent）で生成し、セリフは工程10（VOICEVOX / ElevenLabs）で正確に当てます。
          </div>
          <div class="field">
            <label>絶対に崩したくない文字・バッジ・図柄の指定（任意）</label>
            <input type="text" id="f-detail-lock" value="${esc(state.detailLock)}" placeholder="例：左襟ピン3個、右襟丸バッジ2個、白Tシャツ文字「那須山 千春」">
          </div>
          <div class="field">
            <label>🎬 完成・生成済みMP4を1本まとめて読み込む（直接生成した場合）</label>
            <input type="file" accept="video/mp4,video/webm,video/quicktime" id="f-final-video-upload">
          </div>
          ${state.scenes.map((sc, i) => `
            <div class="scene-card">
              <div class="scene-card-head">
                <span>シーン ${i + 1} 用プロンプト</span>
                <button type="button" class="btn btn-sm" data-copy-prompt="${i}">📋 コピー</button>
              </div>
              <div style="font-size:12px; color:#334155; margin-bottom:6px; line-height:1.5;">
                ${esc(buildMiniMaxPrompt(sc))}
              </div>
              <input type="file" accept="video/mp4,video/webm" data-scene-clip-file="${i}">
              ${sc.clipUrl ? `<div style="font-size:11.5px; color:#16a34a; font-weight:700; margin-top:4px;">✓ 映像セット済み</div>` : ""}
            </div>
          `).join("")}
        `;
        break;

      case 6:
        inner = `
          <div class="field">
            <label>シーンのつなぎ方</label>
            <select id="f-transition">
              <option value="fade" ${state.transitionType === "fade" ? "selected" : ""}>クロスフェード（滑らかに合体）</option>
              <option value="cut" ${state.transitionType === "cut" ? "selected" : ""}>カット結合（テンポ重視）</option>
            </select>
          </div>
          <div class="field">
            <label>合体済みの1本のMP4動画ファイル（またはURL/パス）</label>
            <input type="text" id="f-final-url" value="${esc(state.finalVideoUrl)}" placeholder="例：media/nasuyama_chiharu_ramen_10s.mp4">
            <input type="file" accept="video/mp4,video/webm" id="f-final-video-upload" style="margin-top:8px;">
          </div>
        `;
        break;

      case 7:
        inner = `
          <div class="field">
            <label>テロップの表示位置</label>
            <select id="f-telop-pos">
              <option value="bottom" ${state.telopPosition === "bottom" ? "selected" : ""}>画面下部（標準）</option>
              <option value="center" ${state.telopPosition === "center" ? "selected" : ""}>画面中央</option>
            </select>
          </div>
          <div class="field">
            <label>テロップ文字サイズ</label>
            <select id="f-telop-size">
              <option value="medium" ${state.telopSize === "medium" ? "selected" : ""}>標準</option>
              <option value="large" ${state.telopSize === "large" ? "selected" : ""}>大きめ（強調）</option>
            </select>
          </div>
          <div class="hint-box">工程2で入力した各シーンのセリフがテロップとして表示されます。</div>
        `;
        break;

      case 8:
        inner = `
          <div class="field">
            <label>冒頭2秒で興味をひくキャッチコピー</label>
            <input type="text" id="f-hook-text" value="${esc(state.hookText)}" placeholder="例：那須塩原で見つけた絶品ラーメン！">
          </div>
          <div class="field">
            <label>サムネイル画像（未選択の場合はシーン1の画像を使用）</label>
            <input type="file" accept="image/*" id="f-hook-img-file">
          </div>
        `;
        break;

      case 9:
        inner = `
          <div class="field">
            <label>BGMの雰囲気</label>
            <select id="f-bgm-type">
              <option value="bright-acoustic" ${state.bgmType === "bright-acoustic" ? "selected" : ""}>明るく親しみやすいアコースティック</option>
              <option value="calm-piano" ${state.bgmType === "calm-piano" ? "selected" : ""}>落ち着いたピアノ・カフェ系</option>
              <option value="upbeat-pop" ${state.bgmType === "upbeat-pop" ? "selected" : ""}>元気でテンポの良いポップ</option>
            </select>
          </div>
          <div class="field">
            <label>BGM音量バランス（%）</label>
            <input type="text" id="f-bgm-vol" value="${esc(state.bgmVolume)}">
          </div>
        `;
        break;

      case 10:
        inner = `
          <div class="field">
            <label>音声エンジン</label>
            <select id="f-voice-engine">
              <option value="voicevox" ${state.voiceEngine === "voicevox" ? "selected" : ""}>VOICEVOX（標準）</option>
              <option value="elevenlabs" ${state.voiceEngine === "elevenlabs" ? "selected" : ""}>ElevenLabs（固定Voice ID）</option>
            </select>
          </div>
          <div class="hint-box">キャラ音声・ナレーションの最終セリフを確認してください。問題なければ次へ進みます。</div>
        `;
        break;

      case 11:
        inner = `
          <div style="margin-bottom:10px;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-auto-caption">✨ SNSのAI向けにキャプション生成</button>
          </div>
          <div class="field">
            <label>投稿キャプション</label>
            <textarea id="f-caption" rows="6">${esc(state.caption)}</textarea>
          </div>
        `;
        break;

      case 12:
        inner = `
          <div style="margin-bottom:10px;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-auto-tags">✨ 店舗・ご縁ガール・内容から自動作成</button>
          </div>
          <div class="field">
            <label>ハッシュタグ</label>
            <textarea id="f-hashtags" rows="3">${esc(state.hashtags)}</textarea>
          </div>
        `;
        break;

      case 13:
        inner = `
          <div class="hint-box">右側の「制作中の動画」でサンプル動画を確認し、確認依頼の送付チェックを行ってください。</div>
          <div class="field">
            <label><input type="checkbox" id="f-sent-partner" ${state.sampleSentPartner ? "checked" : ""}> 参加企業・店舗へ確認用サンプル動画を送付した</label>
          </div>
          ${state.videoKind === "neighbor" ? `
            <div class="field">
              <label><input type="checkbox" id="f-sent-spot" ${state.sampleSentSpot ? "checked" : ""}> 紹介企業・店舗へ確認用サンプル動画を送付した</label>
            </div>
          ` : ""}
          <button type="button" class="btn btn-primary" id="btn-set-sample-status">📤 サンプル送付済みとして記録</button>
        `;
        break;

      case 14:
        inner = `
          <div class="field">
            <label>修正依頼メモ（修正がある場合のみ入力）</label>
            <textarea id="f-revision" rows="3" placeholder="修正箇所があれば記入し、必要な工程に戻って修正後に再送付します">${esc(state.revisionMemo)}</textarea>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button type="button" class="btn btn-warn" id="btn-request-rev">📝 修正対応中にして工程2へ戻る</button>
            <button type="button" class="btn btn-success" id="btn-finalize-delivery">🎉 承認済み・本納品を完了する</button>
          </div>
        `;
        break;
    }

    body.innerHTML = headHtml + inner;
    bindStepInputs(step.id);
  }

  function bindStepInputs(stepId) {
    const val = (id) => document.getElementById(id)?.value ?? "";
    if (stepId === 1) {
      document.getElementById("f-source")?.addEventListener("change", (e) => {
        state.sourceKey = e.target.value;
        const found = registeredSources.find(x => x.key === state.sourceKey);
        if (found) {
          state.storeName = found.name;
          state.area = found.area;
          state.category = found.category;
          state.officialUrl = found.officialUrl;
          state.features = found.features;
          state.wish = found.wish;
          found.photos.slice(0, 5).forEach((p, idx) => {
            if (state.scenes[idx]) state.scenes[idx].imageUrl = p;
          });
        }
        saveState();
        renderStepBody();
        renderSummary();
      });
      document.getElementById("f-kind")?.addEventListener("change", e => { state.videoKind = e.target.value; saveState(); renderSummary(); });
      document.getElementById("f-store")?.addEventListener("input", e => { state.storeName = e.target.value; saveState(); renderSummary(); });
      document.getElementById("f-area")?.addEventListener("input", e => { state.area = e.target.value; saveState(); });
      document.getElementById("f-url")?.addEventListener("input", e => { state.officialUrl = e.target.value; saveState(); });
      document.getElementById("f-features")?.addEventListener("input", e => { state.features = e.target.value; saveState(); });
      document.getElementById("f-wish")?.addEventListener("input", e => { state.wish = e.target.value; saveState(); });
    }
    if (stepId === 2) {
      document.getElementById("btn-auto-script")?.addEventListener("click", autoGenerateScript);
      document.querySelectorAll("[data-scene-title]").forEach(el => {
        el.addEventListener("input", () => { state.scenes[Number(el.dataset.sceneTitle)].title = el.value; saveState(); });
      });
      document.querySelectorAll("[data-scene-speech]").forEach(el => {
        el.addEventListener("input", () => { state.scenes[Number(el.dataset.sceneSpeech)].speech = el.value; saveState(); renderSummary(); });
      });
    }
    if (stepId === 3) {
      document.querySelectorAll("[data-pick-photo]").forEach(btn => {
        btn.addEventListener("click", () => {
          const url = btn.dataset.pickPhoto;
          const emptyIdx = state.scenes.findIndex(s => !s.imageUrl);
          const idx = emptyIdx >= 0 ? emptyIdx : 0;
          state.scenes[idx].imageUrl = url;
          saveState();
          renderStepBody();
          renderSummary();
        });
      });
      document.querySelectorAll("[data-scene-img-file]").forEach(inp => {
        inp.addEventListener("change", () => bindFileReader(inp, (dataUrl) => {
          state.scenes[Number(inp.dataset.sceneImgFile)].imageUrl = dataUrl;
          saveState();
          renderStepBody();
          renderSummary();
        }));
      });
    }
    if (stepId === 4) {
      document.getElementById("f-char")?.addEventListener("change", e => { state.characterId = e.target.value; saveState(); renderStepBody(); renderSummary(); });
    }
    if (stepId === 5) {
      document.getElementById("f-detail-lock")?.addEventListener("input", e => {
        state.detailLock = e.target.value;
        saveState();
      });
      document.getElementById("f-detail-lock")?.addEventListener("change", () => renderStepBody());
      document.querySelectorAll("[data-copy-prompt]").forEach(btn => {
        btn.addEventListener("click", () => {
          const sc = state.scenes[Number(btn.dataset.copyPrompt)];
          const txt = buildMiniMaxPrompt(sc);
          navigator.clipboard?.writeText(txt);
          alert("プロンプトをコピーしました");
        });
      });
      document.querySelectorAll("[data-scene-clip-file]").forEach(inp => {
        inp.addEventListener("change", () => bindFileReader(inp, (url) => {
          state.scenes[Number(inp.dataset.sceneClipFile)].clipUrl = url;
          saveState();
          renderStepBody();
        }));
      });
      document.getElementById("f-final-video-upload")?.addEventListener("change", (e) => bindFileReader(e.target, (url) => {
        state.finalVideoUrl = url;
        saveState();
        renderSummary();
      }));
    }
    if (stepId === 6) {
      document.getElementById("f-transition")?.addEventListener("change", e => { state.transitionType = e.target.value; saveState(); });
      document.getElementById("f-final-url")?.addEventListener("change", e => { state.finalVideoUrl = e.target.value.trim(); saveState(); renderSummary(); });
      document.getElementById("f-final-video-upload")?.addEventListener("change", (e) => bindFileReader(e.target, (url) => {
        state.finalVideoUrl = url;
        saveState();
        renderStepBody();
        renderSummary();
      }));
    }
    if (stepId === 7) {
      document.getElementById("f-telop-pos")?.addEventListener("change", e => { state.telopPosition = e.target.value; saveState(); });
      document.getElementById("f-telop-size")?.addEventListener("change", e => { state.telopSize = e.target.value; saveState(); });
    }
    if (stepId === 8) {
      document.getElementById("f-hook-text")?.addEventListener("input", e => { state.hookText = e.target.value; saveState(); renderSummary(); });
      document.getElementById("f-hook-img-file")?.addEventListener("change", (e) => bindFileReader(e.target, (dataUrl) => {
        state.hookImageUrl = dataUrl;
        saveState();
        renderSummary();
      }));
    }
    if (stepId === 9) {
      document.getElementById("f-bgm-type")?.addEventListener("change", e => { state.bgmType = e.target.value; saveState(); });
      document.getElementById("f-bgm-vol")?.addEventListener("input", e => { state.bgmVolume = e.target.value; saveState(); });
    }
    if (stepId === 10) {
      document.getElementById("f-voice-engine")?.addEventListener("change", e => { state.voiceEngine = e.target.value; saveState(); });
    }
    if (stepId === 11) {
      document.getElementById("btn-auto-caption")?.addEventListener("click", autoGenerateCaptionAndTags);
      document.getElementById("f-caption")?.addEventListener("input", e => { state.caption = e.target.value; saveState(); });
    }
    if (stepId === 12) {
      document.getElementById("btn-auto-tags")?.addEventListener("click", autoGenerateCaptionAndTags);
      document.getElementById("f-hashtags")?.addEventListener("input", e => { state.hashtags = e.target.value; saveState(); });
    }
    if (stepId === 13) {
      document.getElementById("f-sent-partner")?.addEventListener("change", e => { state.sampleSentPartner = e.target.checked; saveState(); });
      document.getElementById("f-sent-spot")?.addEventListener("change", e => { state.sampleSentSpot = e.target.checked; saveState(); });
      document.getElementById("btn-set-sample-status")?.addEventListener("click", () => {
        state.deliveryStatus = "サンプル確認中";
        saveState();
        renderSummary();
        alert("サンプル送付済みとして記録しました。");
      });
    }
    if (stepId === 14) {
      document.getElementById("f-revision")?.addEventListener("input", e => { state.revisionMemo = e.target.value; saveState(); });
      document.getElementById("btn-request-rev")?.addEventListener("click", () => {
        state.deliveryStatus = "修正中";
        state.currentStep = 2;
        saveState();
        renderAll();
      });
      document.getElementById("btn-finalize-delivery")?.addEventListener("click", () => {
        state.deliveryStatus = "本納品完了";
        if (!state.completedSteps.includes(14)) state.completedSteps.push(14);
        saveState();
        renderAll();
        alert("この1本の動画の本納品を確定しました！");
      });
    }
  }

  function renderAll() {
    renderNav();
    renderStepBody();
    renderSummary();
  }

  document.getElementById("btn-prev")?.addEventListener("click", () => {
    if (state.currentStep > 1) {
      state.currentStep -= 1;
      saveState();
      renderAll();
    }
  });

  document.getElementById("btn-mark-done")?.addEventListener("click", () => {
    if (!state.completedSteps.includes(state.currentStep)) {
      state.completedSteps.push(state.currentStep);
    }
    if (state.currentStep < STEPS.length) {
      state.currentStep += 1;
    }
    saveState();
    renderAll();
  });

  document.getElementById("btn-reset-one")?.addEventListener("click", () => {
    if (!confirm("現在の作業内容をリセットして、新しい1本の動画制作を始めますか？")) return;
    state = createDefaultState();
    saveState();
    renderAll();
  });

  document.getElementById("btn-preview-play")?.addEventListener("click", () => {
    if (previewTimer) clearInterval(previewTimer);
    if (state.finalVideoUrl) {
      document.getElementById("preview-video")?.play().catch(() => {});
      return;
    }
    let idx = -1;
    drawPreviewFrame(idx);
    previewTimer = setInterval(() => {
      idx += 1;
      if (idx >= state.scenes.length) idx = -1;
      drawPreviewFrame(idx);
    }, 2000);
  });

  document.getElementById("btn-preview-stop")?.addEventListener("click", () => {
    if (previewTimer) { clearInterval(previewTimer); previewTimer = null; }
    const v = document.getElementById("preview-video");
    if (v) v.pause();
  });

  registeredSources = collectLocalSources();
  renderAll();
  loadFirestoreSources();
})();

