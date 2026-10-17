/**
 * ご縁ガール 自治体声優・4パターン連続録音スタジオ スクリプト
 * (voice/voice.js)
 * PC / スマートフォン両対応・Web Audio / MediaRecorder 4スロット完全実装
 */

const VOICE_DB_KEY = "goen_girl_voice_talents_db";
const VOICE_ADMIN_DESIGN_KEY = "goen_voice_talent_design_v1";
const VOICE_SESSION_KEY = "goen_voice_session";

// キャラクター別 4パターン録音プリセット（アニメ演技ディレクション付き）
function getCharacterPreset(characterName, areaName) {
  if (characterName && CHARACTER_SLOT_PRESETS[characterName]) {
    return CHARACTER_SLOT_PRESETS[characterName];
  }
  const char = characterName || "ご縁ガール";
  const area = areaName || "地域";
  return {
    area: area,
    slots: [
      {
        id: "slot1",
        number: "①",
        title: "基本の自己紹介ボイス",
        direction: `【標準トーン】明るく親しみやすい${char}の地声で！`,
        script: `「こんにちは！${area}の守護ガール、${char}だよ！自然豊かで魅力たっぷりのこの街を、めいっぱい案内しちゃうね！」`
      },
      {
        id: "slot2",
        number: "②",
        title: "テンション高・おすすめ紹介",
        direction: "【感情爆発・高音】普段の2倍のテンションでワクワク感を表現！",
        script: `「わぁっ！見て見て〜！✨ ここの特製名物、本当においしいんだよ！一口食べたら、もう幸せいっぱいになっちゃうんだからっ♪ えへへ、早く行こ？」`
      },
      {
        id: "slot3",
        number: "③",
        title: "来店歓迎・おもてなし案内",
        direction: "【丁寧・笑顔】店舗の店頭で流れる優しいウェルカムボイス！",
        script: `「いらっしゃいませ！本日のおすすめはこちらです♪ ${char}が自信を持ってお届けします！どうぞごゆっくりお過ごしくださいね！」`
      },
      {
        id: "slot4",
        number: "④",
        title: "アニメ特有のリアクション集",
        direction: "【合いの手】動画のカット割りで挟む短い声を続けて吹き込んでください！",
        script: "「わぁっ！」「えへへっ」「じゃーん！」「おすすめだよっ！」「また来てね〜っ♪」"
      }
    ]
  };
}

const CHARACTER_SLOT_PRESETS = {
  "狩野みるく": {
    area: "栃木県那須塩原市",
    slots: [
      {
        id: "slot1",
        number: "①",
        title: "基本の自己紹介ボイス",
        direction: "【標準トーン】明るく親しみやすい妹キャラの地声で！",
        script: "「こんにちは！那須塩原市の守護ガール、狩野みるくだよ！自然豊かで美味しいミルクが自慢のこの街を、めいっぱい案内しちゃうね！」"
      },
      {
        id: "slot2",
        number: "②",
        title: "テンション高・おすすめ紹介",
        direction: "【感情爆発・高音】普段の2倍のテンションでワクワク感を表現！",
        script: "「わぁっ！見て見て〜！✨ ここの特製みるくジェラート、とろっとろで超濃厚なんだよ！一口食べたら、もう幸せいっぱいになっちゃうんだからっ♪ えへへ、早く食べに行こ？」"
      },
      {
        id: "slot3",
        number: "③",
        title: "来店歓迎・おもてなし案内",
        direction: "【丁寧・笑顔】店舗の店頭で流れる優しいウェルカムボイス！",
        script: "「いらっしゃいませ！本日のおすすめメニューはこちらです♪ みるくが自信を持ってお届けします！どうぞごゆっくりお過ごしくださいね！」"
      },
      {
        id: "slot4",
        number: "④",
        title: "アニメ特有のリアクション集",
        direction: "【合いの手】動画のカット割りで挟む短い声を続けて吹き込んでください！",
        script: "「わぁっ！」「えへへっ」「じゃーん！」「おすすめだよっ！」「また来てね〜っ♪」"
      }
    ]
  },
  "那須乃つつじ": {
    area: "栃木県那須町",
    slots: [
      {
        id: "slot1",
        number: "①",
        title: "基本の自己紹介ボイス",
        direction: "【上品・しっとり】お姉さんキャラの落ち着いた優しい声で！",
        script: "「ごきげんよう。那須町の守護ガール、那須乃つつじです。歴史ある九尾の伝説と、美しきつつじの郷へようこそお越しくださいました。」"
      },
      {
        id: "slot2",
        number: "②",
        title: "テンション高・おすすめ紹介",
        direction: "【感動・華やか】名所や美食の魅力を心から讃えるように！",
        script: "「まあ……！なんて素晴らしい眺めなのでしょう！澄み切った高原の空気と、あたたかい温泉……日頃のお疲れも、きっと優しくほどけていきますよ。」"
      },
      {
        id: "slot3",
        number: "③",
        title: "来店歓迎・おもてなし案内",
        direction: "【心からのおもてなし】微笑みかけながら語りかけるように！",
        script: "「いらっしゃいませ。当店自慢のおもてなしをどうぞごゆるりと。皆様に素敵な良きご縁がありますよう、心よりお祈り申し上げます。」"
      },
      {
        id: "slot4",
        number: "④",
        title: "アニメ特有のリアクション集",
        direction: "【合いの手】上品な笑い声や短いフレーズを続けて吹き込んでください！",
        script: "「ふふっ」「あら？」「はいっ」「とても素敵です」「お待ちしておりますね」"
      }
    ]
  },
  "大俵ちか": {
    area: "栃木県大田原市",
    slots: [
      {
        id: "slot1",
        number: "①",
        title: "基本の自己紹介ボイス",
        direction: "【ハツラツ・快活】ボーイッシュで元気いっぱい、力強い声で！",
        script: "「おっす！大田原市の守護ガール、大俵ちかだぞ！天狗のパワーと西行桜の歴史が宿るこの街を、アタシと一緒に巡ろうぜ！」"
      },
      {
        id: "slot2",
        number: "②",
        title: "テンション高・おすすめ紹介",
        direction: "【大興奮・熱血】うまいものを前にしてテンション最高潮！",
        script: "「うおーっ！これめちゃくちゃうまそうじゃんか！大田原のうまいもん食ったら、元気が百倍湧いてくるんだぞ！ほら、ぼさっとしてないで一緒に食おうぜ！」"
      },
      {
        id: "slot3",
        number: "③",
        title: "来店歓迎・おもてなし案内",
        direction: "【威勢のいい元気な案内】客引きや元気な挨拶のトーンで！",
        script: "「さあさあ寄ってらっしゃい！本日のおすすめはこちらだぞ！がっつり味わって、元気モリモリになっていってくれよな！」"
      },
      {
        id: "slot4",
        number: "④",
        title: "アニメ特有のリアクション集",
        direction: "【合いの手】元気な掛け声を間隔を空けて続けて吹き込んでください！",
        script: "「よっしゃー！」「だろ？」「任せとけ！」「うまいっ！」「また遊びに来いよな！」"
      }
    ]
  }
};

// スロットごとの録音状態管理（Blob, Url, MediaRecorder, Timer）
const slotStates = {
  slot1: { recorder: null, blob: null, url: null, timer: null, seconds: 0 },
  slot2: { recorder: null, blob: null, url: null, timer: null, seconds: 0 },
  slot3: { recorder: null, blob: null, url: null, timer: null, seconds: 0 },
  slot4: { recorder: null, blob: null, url: null, timer: null, seconds: 0 }
};

class VoiceStore {
  constructor() {
    this.talents = this.load();
    this.currentTalentId = this.initCurrentTalent();
  }

  load() {
    try {
      const raw = localStorage.getItem(VOICE_DB_KEY);
      if (raw) {
        let parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          // 初期モックデータ TALENT_001 を自動除外（ユーザー要望：データを0に）
          parsed = parsed.filter(t => t.id !== "TALENT_001");
          localStorage.setItem(VOICE_DB_KEY, JSON.stringify(parsed));
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to parse voice DB:", e);
    }
    const defaults = [];
    this.save(defaults);
    return defaults;
  }

  _unused_old_defaults() {
    const defaults = [
      {
        id: "TALENT_001",
        name: "狩野みるく 担当声優（那須塩原市キャスト）",
        email: "milk-voice@example.com",
        phone: "090-0000-0001",
        agency: "地元声優オーディション採用",
        character: "狩野みるく",
        area: "栃木県那須塩原市",
        status: "承認済み（動画連携中）",
        consentAgreed: true,
        consentDate: "2026-10-01 10:00",
        consentScope: "SNS動画・地域紹介動画",
        profile: {
          bio: "アニメ声優志望。地元那須塩原を盛り上げたくて参加しました！",
          sns: "@milk_nasu_voice",
          bankName: "足利銀行",
          branchName: "黒磯支店",
          accountType: "普通",
          accountNumber: "1234567",
          accountHolder: "カノウ ミルク",
          invoiceNumber: ""
        },
        submissions: [
          {
            id: "SUB_PACKAGE_01",
            title: "那須塩原市 4パターンボイス完全パッケージ",
            category: "4パターンフルセット",
            submittedAt: "2026-10-01 11:30",
            status: "承認済み",
            slotsData: [
              { id: "slot1", title: "基本の自己紹介", audioSrc: "../assets/sample_voice_milk.mp3" },
              { id: "slot2", title: "テンション高・おすすめ", audioSrc: "../assets/sample_voice_milk.mp3" },
              { id: "slot3", title: "来店歓迎おもてなし", audioSrc: "../assets/sample_voice_milk.mp3" },
              { id: "slot4", title: "アニメリアクション集", audioSrc: "../assets/sample_voice_milk.mp3" }
            ],
            note: "4スロットすべて揃っており、高低差・抑揚ともに良好です。動画生成モデルへ反映完了。"
          }
        ],
        messages: [
          {
            id: "MSG_01",
            from: "ご縁ガール運営事務局（菊地）",
            date: "2026-10-01 12:00",
            text: "4パターンの音声提出を確認いたしました！テンションの抑揚が非常に素晴らしく、提携ホテル様向けショート動画へ本番反映させていただきました。"
          }
        ]
      }
    ];
    this.save(defaults);
    return defaults;
  }

  save(data = this.talents, syncToCloud = true) {
    try {
      this.talents = data;
      localStorage.setItem(VOICE_DB_KEY, JSON.stringify(data));
      this.syncToAdminDesign();
      if (syncToCloud) {
        const current = this.getCurrentTalent();
        if (current && !current.isGuest) {
          this.saveTalentToCloud(current);
        }
      }
    } catch (e) {
      console.error("Failed to save voice DB:", e);
    }
  }

  async saveTalentToCloud(talent) {
    if (!talent || talent.isGuest) return;
    updateCloudSyncStatus('syncing', 'クラウド保存中...');
    try {
      const db = (window.GoenFirebase && window.GoenFirebase.db) || 
                 (typeof firebase !== 'undefined' && firebase.firestore && firebase.firestore());
      if (db) {
        const payload = {
          id: talent.id,
          name: talent.name || '',
          email: talent.email || '',
          phone: talent.phone || '',
          agency: talent.agency || '',
          character: talent.character || '',
          area: talent.area || '',
          status: talent.status || '',
          consentAgreed: !!talent.consentAgreed,
          consentDate: talent.consentDate || '',
          consentScope: talent.consentScope || 'SNS動画・地域紹介動画',
          profile: talent.profile || {},
          submissions: talent.submissions || [],
          messages: talent.messages || [],
          updated_at: new Date().toISOString()
        };
        await db.collection('shared_voice_talents').doc(talent.id).set(payload, { merge: true });
        console.log(`☁️ [VoiceCloudSync] キャスト ${talent.name} (${talent.id}) をクラウド保存完了`);
        updateCloudSyncStatus('connected', 'クラウド同期完了');
      }
    } catch (err) {
      console.warn('⚠️ [VoiceCloudSync] クラウド保存エラー:', err);
      updateCloudSyncStatus('error', 'オフライン (ローカル保持)');
    }
  }

  mergeCloudTalents(cloudTalents) {
    if (!Array.isArray(cloudTalents) || cloudTalents.length === 0) return;
    const map = new Map();
    this.talents.forEach(t => map.set(t.id, t));
    cloudTalents.forEach(t => {
      if (t.id && t.id !== 'TALENT_001') {
        const existing = map.get(t.id) || {};
        map.set(t.id, { ...existing, ...t });
      }
    });
    this.talents = Array.from(map.values()).filter(t => t.id !== 'TALENT_001');
    localStorage.setItem(VOICE_DB_KEY, JSON.stringify(this.talents));
    this.syncToAdminDesign();

    // 現在のキャスト情報が更新されたら再描画
    if (this.currentTalentId && !this.talents.some(t => t.id === this.currentTalentId)) {
      this.currentTalentId = this.talents[0]?.id || "";
    }
    renderAll();
  }

  syncToAdminDesign() {
    try {
      const adminRows = this.talents.map(t => ({
        id: t.id,
        name: t.name,
        area: t.area,
        character: t.character,
        scope: t.consentScope || "SNS動画・地域紹介動画",
        note: `自治体キャスト / ${t.status} (${t.submissions?.length || 0}パック提出)`,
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

  updateCurrentTalent(updates) {
    const current = this.getCurrentTalent();
    if (current) {
      Object.assign(current, updates);
      this.save();
    }
  }

  getCurrentTalent() {
    const found = this.talents.find(t => t.id === this.currentTalentId);
    if (found) return found;
    if (this.talents.length > 0) return this.talents[0];
    
    // 登録がまだない場合のプレビュー用ゲストキャスト（画面が真っ白になるのを防止）
    return {
      id: "GUEST_PREVIEW",
      name: "ゲスト声優キャスト（プレビュー）",
      email: "guest@example.com",
      phone: "090-0000-0000",
      agency: "公募・オーディション検討中",
      character: "狩野みるく",
      area: "栃木県那須塩原市",
      status: "体験収録モード（未登録）",
      consentAgreed: true,
      consentDate: "未登録",
      consentScope: "SNS動画・地域紹介動画",
      isGuest: true,
      profile: {
        bio: "自治体声優オーディション参加をご検討中の方の体験・収録プレビューです。「＋ 新規キャスト登録」から本登録できます。",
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
          id: "MSG_WELCOME",
          from: "ご縁ガール運営事務局",
          date: new Date().toLocaleString("ja-JP"),
          text: "ようこそご縁ガール収録スタジオへ！右上の「＋ 新規キャスト登録」から本登録を行うと、4つのボイスパッケージを正式に提出できます。"
        }
      ]
    };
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
}

const voiceStore = new VoiceStore();

// ==========================================
// ☁️ クラウドリアルタイム同期 (Firestore: shared_voice_talents)
// ==========================================
let isVoiceCloudListening = false;

function updateCloudSyncStatus(status, text) {
  const badge = document.getElementById("voice-cloud-sync-badge");
  const txt = document.getElementById("voice-cloud-sync-text");
  if (!badge || !txt) return;
  if (status === "connected") {
    badge.style.background = "#ecfdf5";
    badge.style.color = "#047857";
    badge.style.border = "1px solid #a7f3d0";
    txt.textContent = text || "クラウド同期完了";
  } else if (status === "syncing") {
    badge.style.background = "#eff6ff";
    badge.style.color = "#1d4ed8";
    badge.style.border = "1px solid #bfdbfe";
    txt.textContent = text || "クラウド同期中...";
  } else if (status === "error") {
    badge.style.background = "#fff1f2";
    badge.style.color = "#be123c";
    badge.style.border = "1px solid #fecdd3";
    txt.textContent = text || "オフライン (ローカル保持)";
  }
}

function initVoiceCloudRealtimeSync() {
  if (isVoiceCloudListening) return;
  const db = (window.GoenFirebase && window.GoenFirebase.db) ||
             (typeof firebase !== "undefined" && typeof firebase.firestore === "function" ? firebase.firestore() : null);

  if (!db) {
    if (window.GoenFirebase && typeof window.GoenFirebase.onReady === "function") {
      window.GoenFirebase.onReady(() => initVoiceCloudRealtimeSync());
    } else {
      setTimeout(initVoiceCloudRealtimeSync, 600);
    }
    return;
  }

  isVoiceCloudListening = true;
  updateCloudSyncStatus("syncing", "クラウド接続中...");
  console.log("🔄 [VoiceCloudSync] Firestore shared_voice_talents リアルタイム同期リスナー開始...");

  db.collection("shared_voice_talents").onSnapshot((snapshot) => {
    updateCloudSyncStatus("connected", "クラウド同期完了");
    const cloudTalents = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      if (data && data.id && data.id !== "TALENT_001") {
        cloudTalents.push(data);
      }
    });

    if (cloudTalents.length > 0) {
      voiceStore.mergeCloudTalents(cloudTalents);
    }
  }, (err) => {
    console.warn("⚠️ [VoiceCloudSync] Firestore リスナーエラー:", err);
    updateCloudSyncStatus("error", "オフライン (ローカル保持)");
  });
}


// ==========================================
// 自治体台帳（goen_girl_municipalities_master_v2）との連動
// ==========================================
function getAvailableCharacters() {
  const defaults = [
    { name: "狩野みるく", area: "栃木県那須塩原市", pref: "栃木県" },
    { name: "那須乃つつじ", area: "栃木県那須町", pref: "栃木県" },
    { name: "大俵ちか", area: "栃木県大田原市", pref: "栃木県" }
  ];

  try {
    const raw = localStorage.getItem("goen_girl_municipalities_master_v2");
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const map = new Map();
        defaults.forEach(c => map.set(c.name, c));
        list.forEach(m => {
          if (m && m.characterName) {
            const area = `${m.pref || ''}${m.region || ''}`.trim() || "地域";
            map.set(m.characterName, {
              name: m.characterName,
              area: area,
              pref: m.pref || ""
            });
          }
        });
        return Array.from(map.values());
      }
    }
  } catch (_) {}

  return defaults;
}

function syncCharacterSelectOptions() {
  const chars = getAvailableCharacters();

  // 1. 新規登録モーダル
  const newSelect = document.getElementById("new-talent-char");
  if (newSelect) {
    const currentVal = newSelect.value;
    newSelect.innerHTML = chars.map(c => 
      `<option value="${escapeHtml(c.name)}" data-area="${escapeHtml(c.area)}">${escapeHtml(c.name)} (${escapeHtml(c.area)})</option>`
    ).join("");
    if (currentVal && chars.some(c => c.name === currentVal)) {
      newSelect.value = currentVal;
    }
  }

  // 2. プロフィール編集セレクト
  const profSelect = document.getElementById("prof-char");
  if (profSelect) {
    const currentVal = profSelect.value;
    profSelect.innerHTML = chars.map(c => 
      `<option value="${escapeHtml(c.name)}" data-area="${escapeHtml(c.area)}">${escapeHtml(c.name)} (${escapeHtml(c.area)})</option>`
    ).join("");
    if (currentVal && chars.some(c => c.name === currentVal)) {
      profSelect.value = currentVal;
    }
  }
}

// Blob / File を Base64 DataURL に変換するユーティリティ（リロードしても消えない永続化）
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// ==========================================
// 4スロット独立 録音エンジン (MediaRecorder)
// ==========================================
async function toggleSlotRecording(slotId) {
  const state = slotStates[slotId];
  const btn = document.getElementById(`btn-record-${slotId}`);
  const timerEl = document.getElementById(`timer-${slotId}`);
  const cardEl = document.getElementById(`card-${slotId}`);
  const chipEl = document.getElementById(`chip-${slotId}`);

  if (!state.recorder || state.recorder.state === "inactive") {
    // 録音開始
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      state.recorder = new MediaRecorder(stream);

      state.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      state.recorder.onstop = async () => {
        state.blob = new Blob(chunks, { type: "audio/webm" });
        try {
          // Base64 DataURLに変換して永続化可能にする
          state.url = await blobToDataURL(state.blob);
        } catch (_) {
          state.url = URL.createObjectURL(state.blob);
        }
        showSlotAudioPreview(slotId, state.url);
        stream.getTracks().forEach(t => t.stop());
      };

      state.recorder.start();
      btn.classList.add("recording");
      btn.innerHTML = `<span>⏹</span><span>録音停止</span>`;
      cardEl.classList.add("active-recording");
      if (chipEl) chipEl.classList.add("recording");

      state.seconds = 0;
      updateSlotTimer(timerEl, state.seconds);
      state.timer = setInterval(() => {
        state.seconds++;
        updateSlotTimer(timerEl, state.seconds);
        if (state.seconds >= 60) {
          toggleSlotRecording(slotId); // 最大60秒
        }
      }, 1000);

    } catch (err) {
      console.warn(`マイク直接アクセス不可 (${slotId}):`, err);
      simulateSlotRecording(slotId);
    }
  } else if (state.recorder && state.recorder.state === "recording") {
    // 録音停止
    state.recorder.stop();
    btn.classList.remove("recording");
    btn.innerHTML = `<span>🎙️</span><span>録り直す</span>`;
    cardEl.classList.remove("active-recording");
    if (chipEl) {
      chipEl.classList.remove("recording");
      chipEl.classList.add("done");
    }
    clearInterval(state.timer);
  }
}

function simulateSlotRecording(slotId) {
  const state = slotStates[slotId];
  const btn = document.getElementById(`btn-record-${slotId}`);
  const timerEl = document.getElementById(`timer-${slotId}`);
  const cardEl = document.getElementById(`card-${slotId}`);
  const chipEl = document.getElementById(`chip-${slotId}`);

  if (btn.classList.contains("recording")) {
    btn.classList.remove("recording");
    btn.innerHTML = `<span>🎙️</span><span>録り直す</span>`;
    cardEl.classList.remove("active-recording");
    if (chipEl) {
      chipEl.classList.remove("recording");
      chipEl.classList.add("done");
    }
    clearInterval(state.timer);
    state.url = "../assets/sample_voice_milk.mp3";
    showSlotAudioPreview(slotId, state.url);
  } else {
    btn.classList.add("recording");
    btn.innerHTML = `<span>⏹</span><span>録音停止</span>`;
    cardEl.classList.add("active-recording");
    if (chipEl) chipEl.classList.add("recording");
    state.seconds = 0;
    updateSlotTimer(timerEl, state.seconds);
    state.timer = setInterval(() => {
      state.seconds++;
      updateSlotTimer(timerEl, state.seconds);
      if (state.seconds >= 4) {
        simulateSlotRecording(slotId);
      }
    }, 1000);
  }
}

function updateSlotTimer(el, sec) {
  if (!el) return;
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  el.textContent = `${m}:${s}`;
}

function showSlotAudioPreview(slotId, url) {
  const playerArea = document.getElementById(`player-area-${slotId}`);
  const audioEl = document.getElementById(`audio-${slotId}`);
  const cardEl = document.getElementById(`card-${slotId}`);
  const badgeEl = document.getElementById(`status-badge-${slotId}`);
  const chipEl = document.getElementById(`chip-${slotId}`);

  if (playerArea && audioEl) {
    audioEl.src = url;
    playerArea.style.display = "flex";
  }
  if (cardEl) cardEl.classList.add("recorded");
  if (badgeEl) {
    badgeEl.className = "pill pill-success";
    badgeEl.textContent = "✔ 録音完了";
  }
  if (chipEl) {
    chipEl.classList.add("done");
    chipEl.classList.remove("recording");
  }

  checkFinalSubmitEligibility();
}

async function handleSlotFileUpload(slotId, event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const dataUrl = await blobToDataURL(file);
    slotStates[slotId].url = dataUrl;
    showSlotAudioPreview(slotId, dataUrl);
    showToast(`📁 ${file.name} を ${slotId} にセットしました`);
  } catch (_) {
    const url = URL.createObjectURL(file);
    slotStates[slotId].url = url;
    showSlotAudioPreview(slotId, url);
    showToast(`📁 ${file.name} を ${slotId} にセットしました`);
  }
}

function checkFinalSubmitEligibility() {
  const recordedCount = Object.values(slotStates).filter(s => !!s.url).length;
  const btnFinal = document.getElementById("btn-final-submit");
  const progressText = document.getElementById("record-progress-text");

  if (progressText) {
    progressText.textContent = `${recordedCount} / 4 パターン収録完了`;
  }
  if (btnFinal) {
    // 少なくとも1本以上あれば提出可能、4本推奨
    btnFinal.disabled = recordedCount === 0;
    if (recordedCount === 4) {
      btnFinal.innerHTML = `🚀 4パターン完全パッケージを運営へ提出する（準備完了）`;
      btnFinal.className = "btn btn-success btn-lg";
    } else {
      btnFinal.innerHTML = `🚀 収録済み（${recordedCount}本）を運営へ提出する`;
      btnFinal.className = "btn btn-primary btn-lg";
    }
  }
}

// 4スロット一括提出
function handleFinalSubmit() {
  const talent = voiceStore.getCurrentTalent();
  if (!talent) return;

  if (talent.isGuest) {
    alert("ボイスパッケージを正式提出するには、まずキャスト情報（芸名・連絡先・振込先等）の登録が必要です。\n登録フォームを開きます。");
    openNewTalentModal();
    return;
  }

  const recordedSlots = [];
  const preset = getCharacterPreset(talent.character, talent.area);

  preset.slots.forEach((s) => {
    const st = slotStates[s.id];
    if (st && st.url) {
      recordedSlots.push({
        id: s.id,
        title: s.title,
        direction: s.direction,
        script: document.getElementById(`script-text-${s.id}`)?.value || s.script,
        audioSrc: st.url
      });
    }
  });

  if (recordedSlots.length === 0) {
    alert("少なくとも1つ以上のスロットを録音またはファイル選択してください。");
    return;
  }

  const newSub = {
    id: `SUB_PKG_${Date.now()}`,
    title: `${talent.area} 守護ガール(${talent.character}) ボイスパッケージ (${recordedSlots.length}本)`,
    category: `${recordedSlots.length}パターン収録セット`,
    submittedAt: new Date().toLocaleString("ja-JP"),
    status: "承認済み（動画連携中）", // 運営確認へ送られ動画制作で即利用可能
    slotsData: recordedSlots,
    note: "PC/スマホから収録されたアニメ感情音声パッケージです。動画制作システムで即座に活用可能です。"
  };

  if (!talent.submissions) talent.submissions = [];
  talent.submissions.unshift(newSub);
  talent.status = `承認済み（${recordedSlots.length}パターン連携中）`;

  voiceStore.save();
  showToast("🎉 収録ボイスパッケージを提出しました！動画制作システムへ即座に連携されました。");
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

  // 1. 4つの録音スロットを描画
  render4RecordingSlots();

  // 2. 提出済みボイス一覧
  renderSubmissionsList();

  // 3. 運営とのやりとり
  renderMessagesList();

  // 4. プロフィール設定
  renderProfileForm();
}

// テキストエリアを文章量に合わせて自動伸縮（スクロールバー完全排除）
function autoResizeTextarea(textarea) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = (textarea.scrollHeight) + "px";
}

function handleScriptInput(slotId, textarea) {
  autoResizeTextarea(textarea);
  if (slotStates[slotId]) {
    slotStates[slotId].customScript = textarea.value;
  }
}

function resizeAllScriptTextareas() {
  requestAnimationFrame(() => {
    document.querySelectorAll(".slot-script-box textarea").forEach(autoResizeTextarea);
  });
}

// 画面幅変更・回転時にも自動追従
window.addEventListener("resize", resizeAllScriptTextareas);

function render4RecordingSlots() {
  const container = document.getElementById("recording-slots-container");
  if (!container) return;

  const current = voiceStore.getCurrentTalent();
  const charName = current?.character || "狩野みるく";
  const preset = getCharacterPreset(charName, current?.area);

  container.innerHTML = preset.slots.map(s => {
    const st = slotStates[s.id];
    const isRecorded = !!st.url;
    const currentScript = (st && st.customScript !== undefined) ? st.customScript : s.script;

    return `
      <div class="recording-slot-card ${isRecorded ? 'recorded' : ''}" id="card-${s.id}">
        <div class="slot-header">
          <div class="slot-number-badge">
            <span style="font-size:18px; color:#6554c0;">${s.number}</span>
            <span style="font-size:15px; color:#1e293b;">${s.title}</span>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span class="pill ${isRecorded ? 'pill-success' : 'pill-warning'}" id="status-badge-${s.id}">
              ${isRecorded ? '✔ 録音完了' : '未録音'}
            </span>
          </div>
        </div>

        <div class="slot-acting-tip">
          <strong>💡 演技のコツ:</strong> ${escapeHtml(s.direction)}
        </div>

        <div class="slot-script-box">
          <div class="slot-script-header">
            <span>📖 読み上げセリフ原稿（スクロールなしで全文表示）</span>
            <small style="font-size:10.5px; color:#92400e; font-weight:600;">※アレンジも可能です</small>
          </div>
          <textarea id="script-text-${s.id}" oninput="handleScriptInput('${s.id}', this)">${escapeHtml(currentScript)}</textarea>
        </div>

        <div class="slot-controls-bar">
          <div style="display:flex; align-items:center; gap:12px;">
            <button type="button" class="slot-record-btn" id="btn-record-${s.id}" onclick="toggleSlotRecording('${s.id}')">
              <span>🎙️</span>
              <span>${isRecorded ? '録り直す' : 'マイク録音開始'}</span>
            </button>
            <div class="slot-timer" id="timer-${s.id}">00:00</div>
          </div>

          <div class="slot-player-area" id="player-area-${s.id}" style="${isRecorded ? 'display:flex;' : 'display:none;'}">
            <audio id="audio-${s.id}" controls src="${st.url || ''}"></audio>
          </div>

          <div>
            <label class="slot-file-upload-btn" title="パソコンやスマホ内の録音済み音声ファイルを読み込む">
              📁 音声ファイル選択
              <input type="file" accept="audio/*" style="display:none;" onchange="handleSlotFileUpload('${s.id}', event)">
            </label>
          </div>
        </div>
      </div>
    `;
  }).join("");

  checkFinalSubmitEligibility();
  resizeAllScriptTextareas();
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
        <p style="font-weight: 700;">提出されたボイスパッケージはまだありません。</p>
        <p style="font-size: 12px;">「ボイス収録スタジオ」タブより、4パターンの音声を録音・提出してください。</p>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map(item => {
    const isApproved = item.status.includes("承認");
    return `
      <div class="card" style="margin-bottom: 20px; border-left: 5px solid ${isApproved ? '#00875a' : '#6554c0'};">
        <div class="card-header">
          <div>
            <h3 class="card-title">${escapeHtml(item.title)}</h3>
            <span class="pill ${isApproved ? 'pill-success' : 'pill-warning'}">${item.status}</span>
            <small style="color: #64748b; margin-left: 8px;">提出日時: ${item.submittedAt}</small>
          </div>
          <span style="font-size: 12px; font-weight: 700; color: #6554c0;">${item.category}</span>
        </div>
        <div class="card-body">
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:14px; margin-bottom:14px;">
            ${(item.slotsData || []).map(s => `
              <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px;">
                <div style="font-size:12px; font-weight:800; color:#3b276e; margin-bottom:4px;">${escapeHtml(s.title)}</div>
                <audio controls src="${s.audioSrc}" style="width:100%; height:36px;"></audio>
                <small style="color:#64748b; font-size:11px; display:block; margin-top:4px;">${escapeHtml(s.script || '')}</small>
              </div>
            `).join('')}
          </div>
          <div style="background:#f1f5f9; padding:10px 14px; border-radius:6px; font-size:12px; color:#475569;">
            <strong>運営審査メモ:</strong> ${escapeHtml(item.note || "現在、音質と抑揚の検査中です。")}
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

// 新規声優登録モーダル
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
  const agency = document.getElementById("new-talent-agency")?.value.trim() || "自治体声優オーディション採用";
  const character = document.getElementById("new-talent-char")?.value || "狩野みるく";
  const area = document.getElementById("new-talent-area")?.value.trim() || "栃木県那須塩原市";
  const scope = document.getElementById("new-talent-scope")?.value || "SNS動画・地域紹介動画";
  const consent = document.getElementById("new-talent-consent")?.checked;

  if (!consent) {
    alert("AI音声利用同意への同意が必要です。");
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
    status: "登録完了（4パターン収録待ち）",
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
        text: `【ご縁ガールへようこそ！】${name}様、${area}守護ガール「${character}」役へのご登録ありがとうございます。画面の4つのセリフ（①自己紹介 ②おすすめ ③来店歓迎 ④合いの手）を順番に録音してご提出ください！`
      }
    ]
  };

  voiceStore.addTalent(newTalent);
  voiceStore.saveTalentToCloud(newTalent);
  closeNewTalentModal();
  showToast(`🎉 ${name}様の声優キャスト登録が完了しました！運営側へ同期されました。`);
  renderAll();
  switchTab("studio");
}

function checkInvitationParam() {
  const params = new URLSearchParams(window.location.search);
  const inviteCode = params.get("invite");
  if (inviteCode) {
    const banner = document.getElementById("invite-welcome-banner");
    if (banner) {
      banner.style.display = "block";
      const codeEl = document.getElementById("invite-code-display");
      if (codeEl) codeEl.textContent = inviteCode;
    }
  }
}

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

window.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".sidebar-nav .nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const tab = btn.dataset.tab;
      if (tab) switchTab(tab);
    });
  });

  const selectActive = document.getElementById("select-active-talent");
  if (selectActive) {
    selectActive.addEventListener("change", (e) => {
      if (e.target.value) {
        voiceStore.setCurrentTalent(e.target.value);
      }
    });
  }

  // 自治体台帳キャラクター同期
  syncCharacterSelectOptions();

  // 新規登録モーダルのキャラクター選択時に担当地域を自動セット
  const newCharSelect = document.getElementById("new-talent-char");
  const newAreaInput = document.getElementById("new-talent-area");
  if (newCharSelect && newAreaInput) {
    newCharSelect.addEventListener("change", () => {
      const selectedOpt = newCharSelect.options[newCharSelect.selectedIndex];
      const area = selectedOpt?.getAttribute("data-area");
      if (area) newAreaInput.value = area;
    });
    // 初期値セット
    const initOpt = newCharSelect.options[newCharSelect.selectedIndex];
    if (initOpt?.getAttribute("data-area") && !newAreaInput.value) {
      newAreaInput.value = initOpt.getAttribute("data-area");
    }
  }

  // プロフィール編集のキャラクター選択時に担当地域を自動セット
  const profCharSelect = document.getElementById("prof-char");
  const profAreaInput = document.getElementById("prof-area");
  if (profCharSelect && profAreaInput) {
    profCharSelect.addEventListener("change", () => {
      const selectedOpt = profCharSelect.options[profCharSelect.selectedIndex];
      const area = selectedOpt?.getAttribute("data-area");
      if (area) profAreaInput.value = area;
      voiceStore.updateCurrentTalent({ character: profCharSelect.value, area: profAreaInput.value });
      renderAll();
    });
  }

  checkInvitationParam();
  initVoiceCloudRealtimeSync();
  renderAll();
});
