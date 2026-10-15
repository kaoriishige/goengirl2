import os

script_code = """  <!-- スタジオ用スクリプト -->
  <script>
    // ==========================================
    // 1. 神クオリティ実写×キャラクターアニメーション 3大プリセット定義
    // (Google Flow / Kling AI 生成による最高峰クオリティ実演動画)
    // ==========================================
    const VIDEO_PRESETS = {
      v1: {
        id: "v1",
        title: "那須塩原駅西口〜ホテル到着・ひと休み編",
        duration: 30,
        src: "../assets/nasu-midcity-demo-03-web.mp4",
        badge: "🌟 30秒ショート最適版 (駅徒歩3分・ロビー)",
        scenes: [
          {
            id: 1,
            start: 0,
            end: 6.0,
            speaker: "milk",
            tag: "🚆 駅前スタート",
            hookTitle: "那須塩原駅 西口からお届け！",
            subtitle: "那須塩原駅西口からスタート！那須ミッドシティホテルをご案内するよ！"
          },
          {
            id: 2,
            start: 6.0,
            end: 14.0,
            speaker: "moo",
            tag: "🚶 徒歩約3分",
            hookTitle: "ホテルまで徒歩約3分だモー！",
            subtitle: "駅からまっすぐ歩いてすぐ到着！重い荷物があっても安心だモー！"
          },
          {
            id: 3,
            start: 14.0,
            end: 22.0,
            speaker: "milk",
            tag: "🏨 ホテル到着",
            hookTitle: "那須ミッドシティホテルに到着！",
            subtitle: "外観もスタイリッシュ！観光にもビジネスにも最高のロケーション！"
          },
          {
            id: 4,
            start: 22.0,
            end: 30.0,
            speaker: "moo",
            tag: "☕ ロビーでひと休み",
            hookTitle: "ひと休みしてチェックインだモー！",
            subtitle: "コーヒーを飲んでホッと一息！公式サイトから予約してほしいモー！"
          }
        ]
      },
      v2: {
        id: "v2",
        title: "那須ハイランドパーク観光〜ホテルロビー編",
        duration: 40,
        src: "../assets/nasu-midcity-demo-02-web.mp4",
        badge: "🎡 40秒観光満喫版 (遊園地・アトラクション)",
        scenes: [
          {
            id: 1,
            start: 0,
            end: 10.0,
            speaker: "milk",
            tag: "🎢 那須ハイランドパーク",
            hookTitle: "大人気！那須ハイランドパーク！",
            subtitle: "那須ハイランドパークにやってきたよ！アトラクションがいっぱい！"
          },
          {
            id: 2,
            start: 10.0,
            end: 22.0,
            speaker: "moo",
            tag: "🐮 アトラクション乗車",
            hookTitle: "アトラクション楽しいモー！",
            subtitle: "モーちゃんも乗っちゃうモー！風が気持ちよくて最高だモー！"
          },
          {
            id: 3,
            start: 22.0,
            end: 32.0,
            speaker: "milk",
            tag: "🏨 ホテルへ移動",
            hookTitle: "遊んだ後はミッドシティホテルへ！",
            subtitle: "いっぱい遊んだ後は、駅チカの那須ミッドシティホテルへ直行！"
          },
          {
            id: 4,
            start: 32.0,
            end: 40.0,
            speaker: "moo",
            tag: "☕ ロビーで乾杯",
            hookTitle: "快適ステイを楽しむモー！",
            subtitle: "チェックインしてのんびりステイ！那須旅行はこれで決まりだモー！"
          }
        ]
      },
      v3: {
        id: "v3",
        title: "那須高原展望台（恋人の聖地）〜ホテル全貌編",
        duration: 63,
        src: "../assets/karino-milk-sample-web.mp4",
        badge: "🌄 63秒フルバージョン (展望台・ホテル・音声完全同期)",
        scenes: [
          {
            id: 1,
            start: 0,
            end: 8.0,
            speaker: "milk",
            tag: "🏨 ホテル前ご挨拶",
            hookTitle: "那須ミッドシティホテルの狩野みるくです！",
            subtitle: "こんにちは！那須ミッドシティホテルの狩野みるくです！"
          },
          {
            id: 2,
            start: 8.0,
            end: 18.0,
            speaker: "moo",
            tag: "🐮 モーちゃん登場",
            hookTitle: "モーちゃんだモー！よろしくモー！",
            subtitle: "モーちゃんだモー！どこへ遊びに行くにも超便利なホテルだモー！"
          },
          {
            id: 3,
            start: 18.0,
            end: 35.0,
            speaker: "milk",
            tag: "🌄 恋人の聖地・那須高原展望台",
            hookTitle: "第100番目の恋人の聖地！",
            subtitle: "那須高原展望台からは関東平野が一望！絶景スポットだよ！"
          },
          {
            id: 4,
            start: 35.0,
            end: 50.0,
            speaker: "milk",
            tag: "🍳 朝食＆客室",
            hookTitle: "快適客室＆美味しい朝食！",
            subtitle: "ホテルに戻れば清潔な客室と、美味しい地元野菜の朝食が待ってるよ！"
          },
          {
            id: 5,
            start: 50.0,
            end: 63.0,
            speaker: "moo",
            tag: "✨ 公式予約特典",
            hookTitle: "公式サイトから予約するんだモー！",
            subtitle: "那須旅行の拠点に超おすすめ！みんなも遊びに来てほしいモー！"
          }
        ]
      }
    };

    let currentPresetKey = 'v1';
    let currentData = VIDEO_PRESETS.v1;
    let isOverlayTelopEnabled = true;

    const mainVideo = document.getElementById("mainVideo");
    const overlayCanvas = document.getElementById("overlayCanvas");
    const ctx = overlayCanvas.getContext("2d");

    // ==========================================
    // 2. プリセット切り替え
    // ==========================================
    function switchVideoPreset(key) {
      if (!VIDEO_PRESETS[key]) return;
      currentPresetKey = key;
      currentData = VIDEO_PRESETS[key];

      document.querySelectorAll(".btn-video-tab").forEach(tab => tab.classList.remove("active"));
      const activeTab = document.getElementById("tab-" + key);
      if (activeTab) activeTab.classList.add("active");

      mainVideo.pause();
      mainVideo.src = currentData.src;
      mainVideo.load();

      document.getElementById("video-info-badge").textContent = currentData.badge;
      updateTimerDisplay();
      renderTimelineUI();

      mainVideo.onloadeddata = () => {
        drawOverlay(0);
      };
    }

    function toggleOverlayTelop(enabled) {
      isOverlayTelopEnabled = enabled;
      drawOverlay(mainVideo.currentTime || 0);
    }

    // ==========================================
    // 3. 動画プレイヤー連携
    // ==========================================
    function togglePlay() {
      if (mainVideo.paused) {
        mainVideo.play();
      } else {
        mainVideo.pause();
      }
      updatePlayButtonUI();
    }

    function restartVideo() {
      mainVideo.currentTime = 0;
      mainVideo.play();
      updatePlayButtonUI();
    }

    function updatePlayButtonUI() {
      const playIcon = document.getElementById("play-icon");
      const playText = document.getElementById("play-text");
      if (mainVideo.paused) {
        playIcon.textContent = "▶";
        playText.textContent = "動画を再生";
      } else {
        playIcon.textContent = "⏸";
        playText.textContent = "一時停止";
      }
    }

    mainVideo.addEventListener("play", updatePlayButtonUI);
    mainVideo.addEventListener("pause", updatePlayButtonUI);

    mainVideo.addEventListener("timeupdate", () => {
      const t = mainVideo.currentTime;
      updateTimerDisplay();
      updateTimelineActive(t);
      drawOverlay(t);
    });

    function updateTimerDisplay() {
      const curT = mainVideo.currentTime || 0;
      const totalT = currentData.duration;
      const curM = String(Math.floor(curT / 60)).padStart(2, '0');
      const curS = String(Math.floor(curT % 60)).padStart(2, '0');
      const totM = String(Math.floor(totalT / 60)).padStart(2, '0');
      const totS = String(Math.floor(totalT % 60)).padStart(2, '0');
      document.getElementById("playback-timer").textContent = `${curM}:${curS} / ${totM}:${totS}`;
    }

    function seekTo(sec) {
      mainVideo.currentTime = sec;
      drawOverlay(sec);
      updateTimelineActive(sec);
    }

    function renderTimelineUI() {
      const container = document.getElementById("timeline-list");
      if (!currentData || !container) return;

      container.innerHTML = currentData.scenes.map((s) => {
        const isMoo = s.speaker === "moo";
        const speakerBadge = isMoo 
          ? `<span style="background:#0284c7; color:#fff; font-size:10px; font-weight:800; padding:2px 6px; border-radius:4px;">🐮 牛のモーちゃん</span>`
          : `<span style="background:#ff2e7e; color:#fff; font-size:10px; font-weight:800; padding:2px 6px; border-radius:4px;">🌸 狩野みるく</span>`;

        return `
          <div class="scene-card" onclick="seekTo(${s.start})" id="scene-card-${s.id}">
            <div class="scene-header">
              <div style="display:flex; align-items:center; gap:6px;">
                ${speakerBadge}
                <span class="scene-hook-tag">${escapeHtml(s.tag)}</span>
              </div>
              <span class="scene-time">${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s</span>
            </div>
            <div style="font-weight: 800; font-size: 13px; color: var(--accent-gold); margin-bottom: 2px;">
              ${escapeHtml(s.hookTitle)}
            </div>
            <div class="scene-script">
              「${escapeHtml(s.subtitle)}」
            </div>
          </div>
        `;
      }).join("");
    }

    function updateTimelineActive(t) {
      if (!currentData) return;
      currentData.scenes.forEach(s => {
        const el = document.getElementById(`scene-card-${s.id}`);
        if (el) {
          if (t >= s.start && t < s.end) {
            el.classList.add("active");
          } else {
            el.classList.remove("active");
          }
        }
      });
    }

    function escapeHtml(str) {
      if (!str) return "";
      return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // ==========================================
    // 4. プロ級テロップ・オーバーレイ描画
    // ==========================================
    function drawOverlay(t) {
      ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
      if (!isOverlayTelopEnabled) return;

      const scene = currentData.scenes.find(s => t >= s.start && t < s.end) || currentData.scenes[currentData.scenes.length - 1];
      if (!scene) return;

      const isMoo = scene.speaker === "moo";
      const speakerName = isMoo ? "牛のモーちゃん" : "狩野みるく";
      const speakerColor = isMoo ? "#0284c7" : "#ff2e7e";
      const speakerEmoji = isMoo ? "🐮 " : "🌸 ";

      // --- ① 上部：フックタイトル（視線誘導バウンド帯） ---
      ctx.save();
      const titleW = overlayCanvas.width - 60;
      const titleH = 68;
      const titleX = 30;
      const titleY = 60;

      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath();
      ctx.roundRect(titleX, titleY, titleW, titleH, 14);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#fbbf24";
      ctx.stroke();

      ctx.font = "900 24px 'Noto Sans JP', sans-serif";
      ctx.fillStyle = "#fbbf24";
      ctx.textAlign = "center";
      ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
      ctx.shadowBlur = 6;
      ctx.fillText(scene.hookTitle, overlayCanvas.width / 2, titleY + 44);
      ctx.restore();

      // --- ② 下部：字幕テロップ座布団（みるく=ピンク / モーちゃん=水色） ---
      ctx.save();
      const boxW = overlayCanvas.width - 50;
      const boxH = 135;
      const boxX = 25;
      const boxY = overlayCanvas.height - 180;

      ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 18);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = speakerColor;
      ctx.stroke();

      // 話者名バッジ
      ctx.fillStyle = speakerColor;
      ctx.beginPath();
      ctx.roundRect(boxX + 16, boxY - 18, 170, 34, 10);
      ctx.fill();

      ctx.font = "800 16px 'Noto Sans JP', sans-serif";
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.fillText(speakerEmoji + speakerName, boxX + 101, boxY + 5);

      // 字幕本文
      ctx.font = "800 23px 'Noto Sans JP', sans-serif";
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "left";
      wrapText(ctx, scene.subtitle, boxX + 22, boxY + 48, boxW - 44, 34);

      ctx.restore();

      // --- ③ 右上：公式ロゴ透かし ---
      ctx.save();
      ctx.font = "800 16px 'Noto Sans JP', sans-serif";
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.textAlign = "right";
      ctx.fillText("🌸 那須ミッドシティホテル × ご縁ガール", overlayCanvas.width - 25, 40);
      ctx.restore();
    }

    function wrapText(context, text, x, y, maxWidth, lineHeight) {
      const words = text.split('');
      let line = '';
      let currentY = y;

      for (let n = 0; n < words.length; n++) {
        const testLine = line + words[n];
        const metrics = context.measureText(testLine);
        const testWidth = metrics.width;
        if (testWidth > maxWidth && n > 0) {
          context.fillText(line, x, currentY);
          line = words[n];
          currentY += lineHeight;
        } else {
          line = testLine;
        }
      }
      context.fillText(line, x, currentY);
    }

    // ==========================================
    // 5. 動画ダウンロード ＆ テロップ合成エクスポート
    // ==========================================
    function downloadCurrentVideo() {
      const a = document.createElement("a");
      a.href = currentData.src;
      a.download = `ご縁ガール_${currentData.title}_${Date.now()}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      alert(`🎉 『${currentData.title}』の動画ファイル（MP4）をダウンロードフォルダに保存しました！`);
    }

    let mediaRecorder = null;
    let recordedChunks = [];

    function startExport() {
      const progressEl = document.getElementById("export-progress");
      const exportBtn = document.getElementById("btn-export-video");
      const secEl = document.getElementById("export-seconds");

      progressEl.style.display = "block";
      exportBtn.disabled = true;

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = 720;
      exportCanvas.height = 1280;
      const expCtx = exportCanvas.getContext("2d");

      mainVideo.currentTime = 0;
      mainVideo.play();

      const stream = exportCanvas.captureStream(30);

      try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const sourceNode = audioCtx.createMediaElementSource(mainVideo);
        const destNode = audioCtx.createMediaStreamDestination();
        sourceNode.connect(destNode);
        sourceNode.connect(audioCtx.destination);
        destNode.stream.getAudioTracks().forEach(track => stream.addTrack(track));
      } catch (e) {
        console.log("Audio capture fallback", e);
      }

      try {
        mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' });
      } catch (e) {
        mediaRecorder = new MediaRecorder(stream);
      }

      recordedChunks = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunks.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ご縁ガール_${currentData.title}_テロップ合成_${Date.now()}.webm`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        progressEl.style.display = "none";
        exportBtn.disabled = false;
        alert("🎉 テロップ合成動画のレンダリングが完了しました！\\n動画を保存しました。");
      };

      mediaRecorder.start();

      function renderExportLoop() {
        if (mediaRecorder && mediaRecorder.state === "recording") {
          expCtx.drawImage(mainVideo, 0, 0, exportCanvas.width, exportCanvas.height);
          expCtx.drawImage(overlayCanvas, 0, 0);
          requestAnimationFrame(renderExportLoop);
        }
      }
      renderExportLoop();

      let remain = currentData.duration;
      secEl.textContent = remain;
      const countTimer = setInterval(() => {
        remain--;
        if (secEl) secEl.textContent = remain;
        if (remain <= 0 || mainVideo.ended) {
          clearInterval(countTimer);
          if (mediaRecorder && mediaRecorder.state === "recording") {
            mediaRecorder.stop();
            mainVideo.pause();
          }
        }
      }, 1000);
    }
"""

target_file = r'c:\Users\user\Desktop\ご縁ガール\video-studio\index.html'
with open(target_file, 'r', encoding='utf-8') as f:
    text = f.read()

marker_start_win = '  <!-- スタジオ用スクリプト -->\r\n  <script>'
marker_start_unix = '  <!-- スタジオ用スクリプト -->\n  <script>'
marker_end_win = '    // ==========================================\r\n    // 7. OpenAI (GPT-4o mini) 連携自動台本生成'
marker_end_unix = '    // ==========================================\n    // 7. OpenAI (GPT-4o mini) 連携自動台本生成'

idx_start = text.find(marker_start_win) if marker_start_win in text else text.find(marker_start_unix)
idx_end = text.find(marker_end_win) if marker_end_win in text else text.find(marker_end_unix)

if idx_start != -1 and idx_end != -1:
    updated = text[:idx_start] + script_code + '\n' + text[idx_end:]
    with open(target_file, 'w', encoding='utf-8') as f:
        f.write(updated)
    print('SUCCESS: Updated video-studio/index.html')
else:
    print('ERROR: markers not found', idx_start, idx_end)
