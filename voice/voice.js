/**
 * ご縁ガール 声優・ボイスクリエイター専用ポータル スクリプト
 * (voice/voice.js)
 */

const VOICE_DB_KEY = "goen_girl_voice_talents_db";
const VOICE_ADMIN_DESIGN_KEY = "goen_voice_talent_design_v1";
const VOICE_SESSION_KEY = "goen_voice_session";

// 初期マスターデータ（クリーンな初期状態）
const INITIAL_VOICE_TALENTS = [
  {
    id: "TALENT_001",
    name: "狩野みるく 担当声優（公式キャスト）",
    email: "milk-voice@example.com",
    phone: "090-0000-0001",
    agency: "フリーランス",
    character: "狩野みるく",
    area: "栃木県那須塩原市",
    status: "承認済み（動画連携中）",
    consentAgreed: true,
    consentDate: "2026-10-01 10:00",
    consentScope: "SNS動画・地域紹介動画",
    profile: {
      bio: "明るく元気な少女ボイス、観光案内ナレーションが得意です。",
      sns: "@milk_voice_official",
      bankName: "足利銀行",
      branchName: "黒磯支店",
      accountType: "普通",
      accountNumber: "1234567",
      accountHolder: "カノウ ミルク",
      invoiceNumber: "T1234567890123"
    },
    submissions: [
      {
        id: "SUB_01",
        title: "公式自己紹介ボイス（標準語Ver.）",
        category: "自己紹介・看板娘",
        script: "「こんにちは！那須塩原市の守護ガール、狩野みるくだよ！自然豊かで美味しいミルクが自慢のこの街を、めいっぱい案内しちゃうね！」",
        submittedAt: "2026-10-01 10:30",
        audioSrc: "../assets/sample_voice_milk.mp3",
        status: "承認済み",
        note: "声質・発音ともにキャラクターイメージと完全に合致しています。"
      },
      {
        id: "SUB_02",
        title: "店舗紹介用 決め台詞ボイス",
        category: "店舗案内",
        script: "「いらっしゃいませ！本日のおすすめメニューはこちら！看板娘のみるくが自信を持ってお届けします♪」",
        submittedAt: "2026-10-02 14:15",
        audioSrc: "../assets/sample_voice_milk_shop.mp3",
        status: "承認済み",
        note: "音質良好。月次ショート動画へのAI音声モデル割り当て完了。"
      }
    ],
    messages: [
      {
        id: "MSG_01",
        from: "運営事務局（菊地）",
        date: "2026-10-02 16:00",
        text: "ご提出いただいた自己紹介ボイスと店舗案内ボイスを承認いたしました！今月度の那須ミッドシティホテル様向けショート動画より本採用させていただきます。"
      }
    ]
  }
];

class VoiceStore {
  constructor() {
    this.talents = this.load();
    this.currentTalentId = this.initCurrentTalent();
  }

  load() {
    try {
      const raw = localStorage.getItem(VOICE_DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn("Failed to parse voice DB:", e);
    }
    // 初期データの保存
    this.save(INITIAL_VOICE_TALENTS);
    return [...INITIAL_VOICE_TALENTS];
  }

  save(data = this.talents) {
    try {
      this.talents = data;
      localStorage.setItem(VOICE_DB_KEY, JSON.stringify(data));
      // admin側の設計台帳とも同期
      this.syncToAdminDesign();
    } catch (e) {
      console.error("Failed to save voice DB:", e);
    }
  }

  syncToAdminDesign() {
    try {
      const adminRows = this.talents.map(t => ({
        id: t.id,
        name: t.name,
        area: t.area,
        character: t.character,
        scope: t.consentScope || "SNS動画・地域紹介動画",
        note: `ポータル登録済 / ${t.status} (${t.submissions?.length || 0}件提出)`,
        created_at: t.consentDate || new Date().toISOString()
      }));
      localStorage.setItem(VOICE_ADMIN_DESIGN_KEY, JSON.stringify(adminRows));
    } catch (_) {}
  }

  initCurrentTalent() {
    const params = new URLSearchParams(window.location.search);
    const talentIdFromUrl = params.get("talentId");
    if (talentIdFromUrl && this.talents.some(t => t.id === talentIdFromUrl)) {
      return talentIdFromUrl;
    }
    const session = sessionStorage.getItem(VOICE_SESSION_KEY);
    if (session && this.talents.some(t => t.id === session)) {
      return session;
    }
    return this.talents[0]?.id || "";
  }

  getCurrentTalent() {
    return this.talents.find(t => t.id === this.currentTalentId) || this.talents[0];
  }

  setCurrentTalent(id) {
    if (this.talents.some(t => t.id === id)) {
      this.currentTalentId = id;
      sessionStorage.setItem(VOICE_SESSION_KEY, id);
      renderAll();
    }
  }

  addTalent(talent) {
    this.talents.unshift(talent);
    this.save();
    this.setCurrentTalent(talent.id);
  }

  updateCurrentTalent(updates) {
    const cur = this.getCurrentTalent();
    if (!cur) return;
    Object.assign(cur, updates);
    this.save();
  }
}

const voiceStore = new VoiceStore();

// ==========================================
// 録音スタジオ（Web Audio / MediaRecorder）
// ==========================================
let mediaRecorder = null;
let audioChunks = [];
let recordTimerInterval = null;
let recordSeconds = 0;
let recordedAudioBlob = null;
let recordedAudioUrl = null;

async function toggleRecording() {
  const micBtn = document.getElementById("btn-mic-record");
  const timerEl = document.getElementById("record-timer");
  const waveArea = document.getElementById("waveform-area");

  if (!mediaRecorder || mediaRecorder.state === "inactive") {
    // 録音開始
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      mediaRecorder = new MediaRecorder(stream);

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        recordedAudioBlob = new Blob(audioChunks, { type: "audio/webm" });
        recordedAudioUrl = URL.createObjectURL(recordedAudioBlob);
        showRecordPreview(recordedAudioUrl);
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      micBtn.classList.add("recording");
      waveArea.classList.add("recording");
      micBtn.setAttribute("title", "録音を停止する");

      recordSeconds = 0;
      updateTimerDisplay(timerEl, recordSeconds);
      recordTimerInterval = setInterval(() => {
        recordSeconds++;
        updateTimerDisplay(timerEl, recordSeconds);
        if (recordSeconds >= 60) {
          toggleRecording(); // 最大60秒で自動停止
        }
      }, 1000);

    } catch (err) {
      console.warn("マイクアクセス不可（シミュレーションモードへ切替）:", err);
      // マイクが使えない環境でもUI動作をシミュレート
      simulateRecording(micBtn, timerEl, waveArea);
    }
  } else if (mediaRecorder && mediaRecorder.state === "recording") {
    // 録音停止
    mediaRecorder.stop();
    micBtn.classList.remove("recording");
    waveArea.classList.remove("recording");
    clearInterval(recordTimerInterval);
    micBtn.setAttribute("title", "録音を開始する");
  }
}

function simulateRecording(micBtn, timerEl, waveArea) {
  if (micBtn.classList.contains("recording")) {
    micBtn.classList.remove("recording");
    waveArea.classList.remove("recording");
    clearInterval(recordTimerInterval);
    showRecordPreview("../assets/sample_voice_milk.mp3");
  } else {
    micBtn.classList.add("recording");
    waveArea.classList.add("recording");
    recordSeconds = 0;
    updateTimerDisplay(timerEl, recordSeconds);
    recordTimerInterval = setInterval(() => {
      recordSeconds++;
      updateTimerDisplay(timerEl, recordSeconds);
      if (recordSeconds >= 5) {
        simulateRecording(micBtn, timerEl, waveArea);
      }
    }, 1000);
  }
}

function updateTimerDisplay(el, sec) {
  if (!el) return;
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  el.textContent = `${m}:${s}`;
}

function showRecordPreview(url) {
  const previewBox = document.getElementById("record-preview-box");
  const audioEl = document.getElementById("record-preview-audio");
  const btnSubmit = document.getElementById("btn-submit-voice");
  if (previewBox && audioEl) {
    audioEl.src = url;
    previewBox.style.display = "flex";
  }
  if (btnSubmit) {
    btnSubmit.disabled = false;
  }
}

function resetRecording() {
  recordedAudioBlob = null;
  recordedAudioUrl = null;
  const previewBox = document.getElementById("record-preview-box");
  const audioEl = document.getElementById("record-preview-audio");
  const timerEl = document.getElementById("record-timer");
  const btnSubmit = document.getElementById("btn-submit-voice");
  if (previewBox) previewBox.style.display = "none";
  if (audioEl) audioEl.src = "";
  if (timerEl) timerEl.textContent = "00:00";
  if (btnSubmit) btnSubmit.disabled = true;
}

// ファイルアップロード受付
function handleAudioFileUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) {
    alert("音声ファイルは20MB以内のものを選択してください。");
    return;
  }
  recordedAudioUrl = URL.createObjectURL(file);
  showRecordPreview(recordedAudioUrl);
  showToast(`📁 音声ファイル「${file.name}」を読み込みました`);
}

// ボイス提出処理
function handleVoiceSubmit(event) {
  event.preventDefault();
  const talent = voiceStore.getCurrentTalent();
  if (!talent) return;

  const title = document.getElementById("voice-sub-title")?.value.trim() || "新規サンプルボイス";
  const category = document.getElementById("voice-sub-category")?.value || "自己紹介・看板娘";
  const script = document.getElementById("voice-sub-script")?.value.trim() || "";

  if (!recordedAudioUrl) {
    alert("マイク録音を行うか、音声ファイルを選択してください。");
    return;
  }

  const newSub = {
    id: `SUB_${Date.now()}`,
    title,
    category,
    script,
    submittedAt: new Date().toLocaleString("ja-JP"),
    audioSrc: recordedAudioUrl,
    status: "審査中（運営確認待ち）",
    note: "運営による音質検査およびAI音声モデル適性チェック中です。"
  };

  if (!talent.submissions) talent.submissions = [];
  talent.submissions.unshift(newSub);
  talent.status = "審査中（音声提出済み）";

  voiceStore.save();
  showToast("🎉 ボイス素材を提出しました！運営による審査を開始します。");
  resetRecording();
  document.getElementById("form-voice-studio")?.reset();
  renderAll();
  switchTab("submissions");
}

// ==========================================
// 画面レンダリング
// ==========================================
function renderAll() {
  const current = voiceStore.getCurrentTalent();
  if (!current) return;

  // サイドバー表示
  const avatarEl = document.getElementById("display-talent-avatar");
  const nameEl = document.getElementById("display-talent-name");
  const charEl = document.getElementById("display-talent-char");
  const badgeMsg = document.getElementById("badge-messages-count");

  if (avatarEl) avatarEl.textContent = current.character?.charAt(0) || "🎙️";
  if (nameEl) nameEl.textContent = current.name || "未設定";
  if (charEl) charEl.textContent = `${current.character} (${current.area})`;
  if (badgeMsg) badgeMsg.textContent = String(current.messages?.length || 0);

  // トップバーセレクタ
  const selectEl = document.getElementById("select-active-talent");
  if (selectEl) {
    selectEl.innerHTML = voiceStore.talents.map(t => 
      `<option value="${t.id}" ${t.id === current.id ? "selected" : ""}>🎙️ ${t.name} (${t.character})</option>`
    ).join("");
  }

  // 1. ボイス収録・提出タブ
  renderScriptPreset();

  // 2. 提出済みボイス一覧
  renderSubmissionsList();

  // 3. 運営とのやりとり
  renderMessagesList();

  // 4. プロフィール設定
  renderProfileForm();
}

function renderScriptPreset() {
  const selectChar = document.getElementById("script-preset-char");
  const scriptArea = document.getElementById("preset-script-text");
  const inputScript = document.getElementById("voice-sub-script");
  if (!selectChar || !scriptArea) return;

  const presets = {
    "狩野みるく": [
      { label: "自己紹介", text: "「こんにちは！那須塩原市の守護ガール、狩野みるくだよ！自然豊かで美味しいミルクが自慢のこの街を、めいっぱい案内しちゃうね！」" },
      { label: "店舗来店歓迎", text: "「いらっしゃいませ！本日のおすすめはこちら！看板娘のみるくが自信を持ってお届けします♪」" },
      { label: "方言・愛嬌", text: "「那須の風はとっても気持ちいいんだよ！ぜひ遊びに来てくんなんしょ〜！」" }
    ],
    "那須乃つつじ": [
      { label: "自己紹介", text: "「ごきげんよう。那須町の守護ガール、那須乃つつじです。歴史ある九尾の伝説と美しいつつじの郷へ、ようこそお越しくださいました。」" },
      { label: "店舗来店歓迎", text: "「当店自慢のおもてなしをどうぞごゆっくり。皆様に良きご縁がありますよう、心より祈念いたします。」" }
    ],
    "大俵ちか": [
      { label: "自己紹介", text: "「おっす！大田原市の守護ガール、大俵ちかだぞ！天狗のパワーと西行桜の歴史を、みんなに届けるぞ！」" },
      { label: "店舗来店歓迎", text: "「さあさあ寄ってらっしゃい！元気が湧いてくる特選メニュー、しっかり味わっていってくれよな！」" }
    ]
  };

  const curChar = voiceStore.getCurrentTalent()?.character || "狩野みるく";
  const list = presets[curChar] || presets["狩野みるく"];

  scriptArea.innerHTML = list.map((item, idx) => `
    <div style="margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px dashed #e2e8f0;">
      <div style="font-size: 11px; font-weight: 800; color: #6554c0; margin-bottom: 4px;">【${item.label}】</div>
      <p style="margin: 0; font-size: 13px; color: #1e293b; line-height: 1.7;">${item.text}</p>
      <button type="button" class="btn btn-secondary btn-sm" style="margin-top: 6px; font-size: 11px;" onclick="applyScriptPreset('${encodeURIComponent(item.text)}')">
        この原稿を入力欄にセット
      </button>
    </div>
  `).join("");
}

function applyScriptPreset(encoded) {
  const text = decodeURIComponent(encoded);
  const inputScript = document.getElementById("voice-sub-script");
  if (inputScript) {
    inputScript.value = text;
    showToast("✍ 原稿をセットしました。マイクボタンを押して録音してください！");
  }
}

function renderSubmissionsList() {
  const container = document.getElementById("submissions-list-container");
  if (!container) return;
  const talent = voiceStore.getCurrentTalent();
  const list = talent?.submissions || [];

  if (list.length === 0) {
    container.innerHTML = `
      <div style="padding: 40px; text-align: center; color: #64748b;">
        <div style="font-size: 36px; margin-bottom: 8px;">🎙️</div>
        <p style="font-weight: 700;">提出されたボイス素材はまだありません。</p>
        <p style="font-size: 12px;">「ボイス収録・提出」タブより、最初のサンプルボイスを録音またはアップロードしてください。</p>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(item => {
    const isApproved = item.status.includes("承認");
    return `
      <div class="card" style="margin-bottom: 16px; border-left: 4px solid ${isApproved ? '#00875a' : '#6554c0'};">
        <div class="card-header">
          <div>
            <h3 class="card-title">${escapeHtml(item.title)}</h3>
            <span class="pill ${isApproved ? 'pill-success' : 'pill-warning'}">${item.status}</span>
            <small style="color: #64748b; margin-left: 8px;">提出日時: ${item.submittedAt}</small>
          </div>
          <span style="font-size: 12px; font-weight: 700; color: #6554c0;">カテゴリ: ${item.category}</span>
        </div>
        <div class="card-body">
          <p style="font-size: 13px; color: #334155; margin-bottom: 12px; line-height: 1.6; background: #f8fafc; padding: 10px 14px; border-radius: 6px;">
            ${escapeHtml(item.script || "（原稿なし）")}
          </p>
          <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;">
            <audio controls src="${item.audioSrc}" style="height: 38px; min-width: 260px;"></audio>
            <div style="font-size: 12px; color: #64748b;">
              <strong>運営メモ:</strong> ${escapeHtml(item.note || "確認中")}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

function renderMessagesList() {
  const container = document.getElementById("messages-list-container");
  if (!container) return;
  const talent = voiceStore.getCurrentTalent();
  const list = talent?.messages || [];

  if (list.length === 0) {
    container.innerHTML = `
      <div style="padding: 30px; text-align: center; color: #64748b;">
        <p>運営事務局からの連絡メッセージはありません。</p>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(m => `
    <div style="background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 20px; margin-bottom: 12px;">
      <div style="display: flex; justify-content: space-between; margin-bottom: 8px;">
        <strong style="color: #6554c0; font-size: 13px;">${escapeHtml(m.from)}</strong>
        <span style="font-size: 11px; color: #94a3b8;">${m.date}</span>
      </div>
      <p style="margin: 0; font-size: 13px; color: #1e293b; line-height: 1.7; white-space: pre-wrap;">${escapeHtml(m.text)}</p>
    </div>
  `).join("");
}

function renderProfileForm() {
  const talent = voiceStore.getCurrentTalent();
  if (!talent) return;

  const prof = talent.profile || {};
  setVal("prof-name", talent.name);
  setVal("prof-email", talent.email);
  setVal("prof-phone", talent.phone);
  setVal("prof-agency", talent.agency);
  setVal("prof-char", talent.character);
  setVal("prof-area", talent.area);
  setVal("prof-bio", prof.bio);
  setVal("prof-sns", prof.sns);
  setVal("prof-bank-name", prof.bankName);
  setVal("prof-branch-name", prof.branchName);
  setVal("prof-account-type", prof.accountType || "普通");
  setVal("prof-account-number", prof.accountNumber);
  setVal("prof-account-holder", prof.accountHolder);
  setVal("prof-invoice", prof.invoiceNumber);

  // 同意状況バッジ
  const consentBadge = document.getElementById("profile-consent-status");
  if (consentBadge) {
    if (talent.consentAgreed) {
      consentBadge.innerHTML = `<span class="pill pill-success">✔ AI音声利用同意 締結済 (${talent.consentDate || '有効'})</span>`;
    } else {
      consentBadge.innerHTML = `<span class="pill pill-warning">⚠️ AI音声利用同意 未確認</span>`;
    }
  }
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val || "";
}

function handleProfileSave(event) {
  event.preventDefault();
  const talent = voiceStore.getCurrentTalent();
  if (!talent) return;

  talent.name = document.getElementById("prof-name")?.value.trim() || talent.name;
  talent.email = document.getElementById("prof-email")?.value.trim() || talent.email;
  talent.phone = document.getElementById("prof-phone")?.value.trim() || talent.phone;
  talent.agency = document.getElementById("prof-agency")?.value.trim() || talent.agency;
  talent.character = document.getElementById("prof-char")?.value || talent.character;
  talent.area = document.getElementById("prof-area")?.value.trim() || talent.area;

  talent.profile = {
    bio: document.getElementById("prof-bio")?.value.trim() || "",
    sns: document.getElementById("prof-sns")?.value.trim() || "",
    bankName: document.getElementById("prof-bank-name")?.value.trim() || "",
    branchName: document.getElementById("prof-branch-name")?.value.trim() || "",
    accountType: document.getElementById("prof-account-type")?.value || "普通",
    accountNumber: document.getElementById("prof-account-number")?.value.trim() || "",
    accountHolder: document.getElementById("prof-account-holder")?.value.trim() || "",
    invoiceNumber: document.getElementById("prof-invoice")?.value.trim() || ""
  };

  voiceStore.save();
  showToast("💾 プロフィールと振込先情報を保存しました！");
  renderAll();
}

// ==========================================
// 新規声優登録モーダル
// ==========================================
function openNewTalentModal() {
  document.getElementById("modal-new-talent")?.classList.add("active");
}

function closeNewTalentModal() {
  document.getElementById("modal-new-talent")?.classList.remove("active");
}

function handleNewTalentSubmit(event) {
  event.preventDefault();
  const name = document.getElementById("new-talent-name")?.value.trim() || "";
  const email = document.getElementById("new-talent-email")?.value.trim() || "";
  const phone = document.getElementById("new-talent-phone")?.value.trim() || "";
  const agency = document.getElementById("new-talent-agency")?.value.trim() || "フリーランス";
  const character = document.getElementById("new-talent-char")?.value || "狩野みるく";
  const area = document.getElementById("new-talent-area")?.value.trim() || "栃木県那須塩原市";
  const scope = document.getElementById("new-talent-scope")?.value || "SNS動画・地域紹介動画";
  const consent = document.getElementById("new-talent-consent")?.checked;

  if (!consent) {
    alert("AI音声利用同意および規約への同意が必要です。");
    return;
  }

  const newId = `TALENT_${Date.now()}`;
  const newTalent = {
    id: newId,
    name,
    email,
    phone,
    agency,
    character,
    area,
    status: "登録完了（ボイス提出待ち）",
    consentAgreed: true,
    consentDate: new Date().toLocaleString("ja-JP"),
    consentScope: scope,
    profile: {
      bio: "",
      sns: "",
      bankName: "",
      branchName: "",
      accountType: "普通",
      accountNumber: "",
      accountHolder: "",
      invoiceNumber: ""
    },
    submissions: [],
    messages: [
      {
        id: `MSG_${Date.now()}`,
        from: "ご縁ガール運営事務局",
        date: new Date().toLocaleString("ja-JP"),
        text: `【ご縁ガールへようこそ！】${name}様、声優キャストへのご登録ありがとうございます。「ボイス収録・提出」タブより、担当キャラクター（${character}）のサンプル音声の録音またはアップロードをお願いいたします。`
      }
    ]
  };

  voiceStore.addTalent(newTalent);
  closeNewTalentModal();
  showToast(`🎉 ${name}様の声優アカウントを登録しました！`);
  renderAll();
  switchTab("studio");
}

// 招待URL（?invite=...）の受付
function checkInvitationParam() {
  const params = new URLSearchParams(window.location.search);
  const inviteCode = params.get("invite");
  if (inviteCode) {
    // 招待用バナーの表示
    const banner = document.getElementById("invite-welcome-banner");
    if (banner) {
      banner.style.display = "block";
      const codeEl = document.getElementById("invite-code-display");
      if (codeEl) codeEl.textContent = inviteCode;
    }
    openNewTalentModal();
  }
}

// タブ切り替え
function switchTab(tabId) {
  document.querySelectorAll(".sidebar-nav .nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-pane").forEach(pane => {
    pane.classList.toggle("active", pane.id === `pane-${tabId}`);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showToast(msg) {
  const toast = document.getElementById("toast-notice");
  if (!toast) return;
  toast.textContent = msg;
  toast.classList.add("active");
  setTimeout(() => toast.classList.remove("active"), 3500);
}

function escapeHtml(str) {
  return String(str || "").replace(/[&<>'"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", "\"": "&quot;"
  }[char]));
}

// 初期化
window.addEventListener("DOMContentLoaded", () => {
  // ナビボタンのイベントリスナー
  document.querySelectorAll(".sidebar-nav .nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      if (tab) switchTab(tab);
    });
  });

  // セレクタ切替
  const selectActive = document.getElementById("select-active-talent");
  if (selectActive) {
    selectActive.addEventListener("change", (e) => {
      voiceStore.setCurrentTalent(e.target.value);
    });
  }

  // 招待パラメータチェック
  checkInvitationParam();

  // レンダリング実行
  renderAll();
});
