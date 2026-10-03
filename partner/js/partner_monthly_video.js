/**
 * ご縁ガール 企業・店舗パートナー用：月次4本進行統合マネージャー（5〜10分で完了するゼロ負担設計）
 */

function renderPartnerMonthlyVideoSection() {
  const container = document.getElementById("partner-monthly-video-container");
  if (!container) return;

  const currentShop = partnerStore ? partnerStore.getCurrentShop() : null;
  const storeId = currentShop ? currentShop.info.id : "C001";

  // videoStore から該当店舗の4プロジェクトを取得
  const projects = window.videoStore ? window.videoStore.getProjects(storeId) : [];
  const targetMonth = projects.map(project => project.month).filter(Boolean).sort().at(-1) || '2026-09';
  const [targetYear, targetMonthNumber] = targetMonth.split('-');
  const targetMonthLabel = `${targetYear}年${Number(targetMonthNumber)}月度`;
  const binding = window.CHARACTER_BINDINGS ? window.CHARACTER_BINDINGS[storeId] : null;
  const costume = binding && window.COSTUME_MASTER ? window.COSTUME_MASTER[binding.costume_id] : null;

  container.innerHTML = `
    <!-- 専属キャラクター＆専用衣装バナー -->
    <div style="background: linear-gradient(135deg, #1e293b, #0f172a); border-radius: 12px; padding: 18px 24px; color: #fff; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
      <div style="display: flex; align-items: center; gap: 16px;">
        <img src="../assets/${binding?.character_id === "CHAR_MILK" ? "karino-milk.png" : binding?.character_id === "CHAR_TSUTSUJI" ? "nasuno-tsutsuji.png" : "otawara-chika.png"}" 
             alt="専用キャラクター" style="width: 56px; height: 56px; border-radius: 999px; object-fit: cover; border: 3px solid #38bdf8; background: #fff;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span style="font-size: 11px; background: #0369a1; padding: 2px 8px; border-radius: 4px; font-weight: 700;">当店舗専属守護ガール</span>
            <span style="font-size: 11px; color: #38bdf8; font-weight: 700;">✔ 店舗専用衣装 固定承認済</span>
          </div>
          <h3 style="margin: 4px 0 2px; font-size: 16px; font-weight: 800;">
            ${binding?.character_id === "CHAR_MILK" ? "狩野みるく (みるく)" : binding?.character_id === "CHAR_TSUTSUJI" ? "那須乃つつじ" : "大俵ちか"} 
            × ${escapeHtml(costume?.costume_name || "店舗制服コラボ衣装")}
          </h3>
          <p style="margin: 0; font-size: 11px; color: #94a3b8;">
            ※ 他店舗の衣装や別キャラクターが使用されることはシステム上ありません。当店舗の専用動画として配信されます。
          </p>
        </div>
      </div>

      <!-- パターン選択（初期設定：パターンB = 自店2本 + 地域紹介2本） -->
      <div style="background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 10px 14px; font-size: 12px;">
        <div style="font-size: 11px; color: #94a3b8; margin-bottom: 4px;">月4本の配信構成比率:</div>
        <div style="font-weight: 700; color: #facc15;">
          ● パターンB（自店動画 2本 ＋ 地域・近隣紹介 2本）
        </div>
      </div>
    </div>

    <!-- 今月の動画4本 カードグリッド -->
      <div style="margin-bottom: 30px;">
      ${projects.length > 0 ? "" : '<div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:16px 20px; margin-bottom:18px; font-size:13px; color:#64748b; text-align:center;">現在、進行中または納品済みの動画はありません。</div>'}
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
        <div>
          <h3 style="font-size: 16px; font-weight: 800; color: #0f172a; margin: 0 0 4px;">🎬 ${targetMonthLabel} 配信動画4本</h3>
          <p style="font-size: 12px; color: #64748b; margin: 0;">1本あたり5〜10分でサクッと確認・承認できます。面倒な長文入力は不要です。</p>
        </div>
        <span class="badge badge-success" style="font-size: 12px; padding: 4px 10px;">${targetMonthLabel}分 4本編成完了</span>
      </div>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 18px;">
        ${projects.map((p, idx) => {
          const isDelivered = p.status === "納品済み";
          const isApproved = p.status === "承認済み";
          const isReviewWait = p.status === "店舗確認待ち" || p.status === "運営確認待ち";
          const isPreviewSample = p.delivery_type === "PREVIEW_DEMO" || p.delivery_type === "PREVIEW";
          
          let cardBorder = "#e2e8f0";
          if (isDelivered) cardBorder = "#10b981";
          else if (isReviewWait) cardBorder = "#f59e0b";

          return `
            <div style="border: 2px solid ${cardBorder}; border-radius: 12px; background: #fff; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,0.06); display: flex; flex-direction: column;">
              <!-- カードヘッダー -->
              <div style="padding: 12px 16px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-size: 14px; font-weight: 800; color: #0284c7;">#第${p.slot_no}本目</span>
                  ${p.type === "self" 
                    ? `<span style="background: #fee2e2; color: #991b1b; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700;">🏢 自店体験動画</span>`
                    : `<span style="background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700;">🤝 地域・近隣紹介</span>`
                  }
                </div>
                <span class="badge ${isDelivered ? "badge-success" : isReviewWait ? "badge-warning" : "badge-info"}" style="font-size: 11px;">
                  ${escapeHtml(p.status)}
                </span>
              </div>

              <!-- カードボディ -->
              <div style="padding: 16px; flex: 1;">
                <div style="font-size: 11px; background: #f1f5f9; display: inline-block; padding: 2px 8px; border-radius: 4px; font-weight: 700; color: #475569; margin-bottom: 8px;">
                  企画分類: ${escapeHtml(p.theme_category)}
                </div>
                <h4 style="margin: 0 0 8px; font-size: 13px; font-weight: 700; line-height: 1.5; color: #1e293b;">
                  ${escapeHtml(p.title)}
                </h4>

                ${p.video_url ? `
                  <div style="margin: 0 0 12px; border: 1px solid ${isPreviewSample ? '#f59e0b' : p.is_demo_delivery ? '#38bdf8' : '#dbe4ee'}; border-radius: 8px; padding: 8px; background: #f8fafc;">
                    ${p.is_demo_delivery ? `<div style="font-size:11px;font-weight:800;color:${isPreviewSample ? '#b45309' : '#0369a1'};margin-bottom:6px;">${isPreviewSample ? '▶ 確認用SAMPLE動画｜紹介元・紹介先が確認する表示例' : '▶ 本納品動画｜紹介元だけが受け取る表示例（SAMPLEなし）'}</div>` : ''}
                    <div style="position:relative;">
                      <video controls preload="metadata" playsinline style="width:100%;max-height:360px;border-radius:6px;background:#0f172a;display:block;">
                        <source src="${escapeHtml(p.video_url)}" type="video/mp4">お使いのブラウザは動画再生に対応していません。
                      </video>
                      ${isPreviewSample ? '<div aria-hidden="true" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;overflow:hidden;border-radius:6px;"><span style="transform:rotate(-22deg);font-size:clamp(28px,7vw,54px);font-weight:900;letter-spacing:.12em;color:rgba(255,255,255,.84);text-shadow:0 2px 5px rgba(0,0,0,.75);border:3px solid rgba(255,255,255,.8);padding:6px 14px;">SAMPLE<br><small style="font-size:.36em;letter-spacing:.08em;">確認用動画</small></span></div>' : ''}
                    </div>
                  </div>
                ` : ''}
                
                <div style="background: #fffbeb; border: 1px dashed #fcd34d; border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; font-size: 11px; color: #92400e; line-height: 1.5;">
                  <strong>冒頭3秒の惹きつけ:</strong><br>
                  ${escapeHtml(p.hook_3sec)}
                </div>

                <p style="font-size: 11px; color: #64748b; line-height: 1.6; margin: 0 0 12px;">
                  ${escapeHtml(p.script_summary)}
                </p>

                ${p.target_spot ? `
                  <div style="font-size: 11px; color: #0369a1; background: #e0f2fe; padding: 6px 10px; border-radius: 6px; margin-bottom: 12px;">
                    📍 紹介先: <strong>${escapeHtml(p.target_spot)}</strong> (掲載許諾済・素材提供済)
                  </div>
                ` : ""}

                ${p.sns_posted ? `
                  <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 6px; padding: 8px 12px; font-size: 11px; color: #166534;">
                    ✔ SNS投稿完了報告済！<br>
                    <a href="${p.sns_post_url}" target="_blank" style="color: #0284c7; font-weight: 700;">Instagramリール投稿を見る ↗</a>
                    <div style="margin-top: 4px; font-size: 10px; color: #555;">
                      再生数: ${(p.metrics?.views || 0).toLocaleString()}回 | 保存: ${p.metrics?.saves || 0}件 | チェックイン送客: ${p.metrics?.checkins || 0}人
                    </div>
                  </div>
                ` : ""}
              </div>

              <!-- カードアクションフッター -->
              <div style="padding: 12px 16px; background: #fafafa; border-top: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px;">
                ${isDelivered ? `
                  <!-- 巡礼ルート & 公式SNS同時配信バッジ -->
                  ${p.target_spot ? `
                    <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:6px; padding:8px 10px; font-size:11px; display:flex; justify-content:space-between; align-items:center;">
                      <span style="color:#1e40af; font-weight:700;">🗺️ 【自店 ➔ ${escapeHtml(p.target_spot)}】散歩巡礼ルート</span>
                      <a href="https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent((window.currentPartner?.info?.name || '那須塩原') + ' ' + (window.currentPartner?.info?.address || ''))}&destination=${encodeURIComponent(p.target_spot)}" target="_blank" style="color:#0284c7; font-weight:700; text-decoration:none;">
                        Googleマップで見る ↗
                      </a>
                    </div>
                  ` : ''}

                  <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:6px; padding:6px 10px; font-size:11px; display:flex; justify-content:space-between; align-items:center;">
                    <span style="color:#166534; font-weight:700;">🚀 ご縁ガール公式SNS同時配信</span>
                    <span style="color:#15803d; font-size:10px; font-weight:800;">✔ 自動キュー予約済</span>
                  </div>
                ${isDelivered ? `
                  <div style="display: flex; gap: 8px;">
                    <a href="${p.video_url}" download class="btn btn-secondary btn-sm" style="flex: 1; text-align: center;">
                      <span>⬇ 動画DL</span>
                    </a>
                    <button class="btn btn-secondary btn-sm" style="flex: 1;" onclick="copyPartnerCaption('${p.project_id}')">
                      <span>📋 本文・タグコピー</span>
                    </button>
                  </div>
                  ${!p.sns_posted ? `
                    <button class="btn btn-primary btn-sm" style="width: 100%; font-weight: 700;" onclick="openSnsReportModal('${p.project_id}')">
                      📱 SNS投稿完了を報告する (URL登録)
                    </button>
                  ` : ""}
                ` : isReviewWait ? `
                  <div style="display: flex; gap: 8px;">
                    <button class="btn btn-success btn-sm" style="flex: 1; font-weight: 700; background: #059669; color: #fff; border: none;" onclick="approveVideoFromPartner('${p.project_id}')">
                      ✔ この動画で承認する
                    </button>
                    <button class="btn btn-secondary btn-sm" style="flex: 1;" onclick="openRevisionRequestModal('${p.project_id}')">
                      ⏱️ 秒数指定で修正依頼
                    </button>
                  </div>
                ` : `
                  <button class="btn btn-secondary btn-sm" style="width: 100%;" onclick="openPartnerPlanModal('${p.project_id}')">
                    企画・台本プレビューを確認
                  </button>
                `}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

// 店舗側での動画承認
function approveVideoFromPartner(projectId) {
  if (!confirm("この動画の内容・テロップ・音声を承認しますか？\n（承認後、納品パッケージが即座に生成されダウンロード可能になります）")) return;

  if (window.videoStore) {
    window.videoStore.updateProject(projectId, {
      status: "納品済み",
      delivery_date: new Date().toISOString().split('T')[0]
    });
    window.videoStore.addAuditLog("店舗動画承認", `店舗ユーザーにより [${projectId}] が承認・即時納品確定されました`);
  }

  alert("✅ 動画を承認しました！\n「動画をDL」および「本文・タグコピー」ボタンからInstagramやTikTokにすぐ投稿できます。");
  renderPartnerMonthlyVideoSection();
  if (typeof renderDeliveries === "function") renderDeliveries();
}

// 秒数指定の修正依頼モーダル
function openRevisionRequestModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;

  const time = prompt(`【秒数指定の修正依頼】\n修正したい箇所（秒数）と内容を入力してください。\n\n例：00:08 営業時間を10時から9時へ修正してください`, "00:08 ");
  if (!time) return;

  if (window.videoStore) {
    window.videoStore.updateProject(projectId, {
      status: "修正中"
    });
    window.videoStore.addAuditLog("店舗修正依頼", `[${projectId}] 修正依頼受付: ${time}`);
  }

  alert("✅ 運営事務局へ修正依頼を送信しました！\nAIエンジンにて3分以内に再生成・修正版がプレビューされます。");
  renderPartnerMonthlyVideoSection();
}

// SNS投稿完了報告
function openSnsReportModal(projectId) {
  const url = prompt("InstagramやTikTok、YouTubeショートに投稿したURLを入力してください：\n（例: https://www.instagram.com/reel/xxxxxx/）");
  if (!url) return;

  if (window.videoStore) {
    window.videoStore.updateProject(projectId, {
      sns_posted: true,
      sns_post_url: url,
      status: "投稿済み"
    });
    window.videoStore.addAuditLog("SNS投稿報告", `店舗が投稿完了URLを登録: ${url}`);
  }

  alert("✅ SNS投稿のご報告ありがとうございます！\n動画の再生数やご縁ガール会員の現地チェックイン成果の計測を開始しました。");
  renderPartnerMonthlyVideoSection();
}

// キャプションコピー
function copyPartnerCaption(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;

  const fullText = `${p.caption}\n\n${p.hashtags}`;
  if (navigator.clipboard) {
    navigator.clipboard.writeText(fullText).then(() => {
      alert("✅ 投稿用本文・ハッシュタグをクリップボードにコピーしました！\nInstagramリールやTikTokの投稿画面にそのまま貼り付けてください。");
    });
  } else {
    alert("コピー完了:\n" + fullText);
  }
}

// 企画確認モーダル
function openPartnerPlanModal(projectId) {
  const p = window.videoStore ? window.videoStore.getProjectById(projectId) : null;
  if (!p) return;
  alert(`【企画詳細】\n${p.title}\n\n【冒頭フック】\n${p.hook_3sec}\n\n【台本要約】\n${p.script_summary}\n\n※ 面倒な入力作業は不要です。撮影素材が必要な場合のみ個別にご案内します。`);
}

if (typeof window !== "undefined") {
  window.renderPartnerMonthlyVideoSection = renderPartnerMonthlyVideoSection;
  window.approveVideoFromPartner = approveVideoFromPartner;
  window.openRevisionRequestModal = openRevisionRequestModal;
  window.openSnsReportModal = openSnsReportModal;
  window.copyPartnerCaption = copyPartnerCaption;
  window.openPartnerPlanModal = openPartnerPlanModal;
}
