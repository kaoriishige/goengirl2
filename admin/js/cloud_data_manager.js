/**
 * admin/js/cloud_data_manager.js
 * 
 * ご縁ガール クラウド全データ統括管理（Firebase Realtime Master Explorer）
 * 
 * 接続先: goengirl-95ce6 (Blaze本番環境)
 * 対象コレクション:
 *  - shared_applications (導入企業本申し込み)
 *  - shared_network_spots (近隣店舗・紹介先施設)
 *  - shared_voice_talents (自治体声優登録・音声)
 *  - shared_illustrators / shared_illustrator_submissions (公認絵師・納品)
 *  - members (一般会員・ファン回遊データ)
 *  - sales & revenue (参加企業数、パネル、グッズ、動画制作、無料/480円/980円会員売上)
 */

(function (window) {
  'use strict';

  const CloudDataManager = {
    data: {
      applications: [],
      networkSpots: [],
      voiceTalents: [],
      illustrators: [],
      submissions: [],
      members: []
    },
    activeFilter: 'all', // all | sales | applications | spots | voice | illustrators | members
    searchQuery: '',
    isListening: false,

    init() {
      console.log('🌐 [CloudDataManager] クラウド全データ統括マネージャー初期化...');
      this.attachEvents();
      this.loadLocalSpotsFallback();
      this.initFirebaseListeners();
      this.updateViews();
    },

    loadLocalSpotsFallback() {
      try {
        const deleted = typeof getDeletedSpotIds === 'function' ? getDeletedSpotIds() : [];
        this.data.networkSpots = this.data.networkSpots.filter(spot => !deleted.includes(spot.spot_id || spot.docId));
        const raw = localStorage.getItem('goen_spot_registrations_v1');
        const spots = typeof getLocalSpotRegistrations === 'function' ? getLocalSpotRegistrations() : JSON.parse(raw || '[]');
        if (!Array.isArray(spots)) return;
        spots.forEach(ls => {
          if (!ls || deleted.includes(ls.spot_id) || ls.spot_id === 'master' || ls.spot_id === 'FAC_C001' || ls.spot_id === 'C001') return;
          const exists = this.data.networkSpots.some(s => 
            (ls.spot_id && s.spot_id === ls.spot_id) || 
            (ls.spot_id && s.docId === ls.spot_id) ||
            (ls.name && s.name && s.name.trim() === ls.name.trim())
          );
          if (!exists) {
            this.data.networkSpots.unshift({ docId: ls.spot_id, ...ls });
          }
        });
      } catch (_) {}
    },

    attachEvents() {
      const searchInput = document.getElementById('cloud-data-search');
      if (searchInput) {
        searchInput.addEventListener('input', (e) => {
          this.searchQuery = e.target.value.trim().toLowerCase();
          this.renderTable();
        });
      }

      const filterButtons = document.querySelectorAll('.cloud-filter-btn');
      filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          filterButtons.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          this.activeFilter = btn.dataset.filter || 'all';
          this.renderTable();
        });
      });

      const exportBtn = document.getElementById('btn-export-cloud-csv');
      if (exportBtn) {
        exportBtn.addEventListener('click', () => this.exportCurrentDataToCsv());
      }

      const refreshBtn = document.getElementById('btn-refresh-cloud-data');
      if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
          this.loadLocalSpotsFallback();
          this.updateViews();
          alert('最新のクラウド同期および売上データを再集計・描画しました。');
        });
      }

      // 他タブや紹介先ページからの登録をリアルタイム検知してダッシュボード即時更新
      window.addEventListener('storage', (e) => {
        if (!e.key || e.key === 'goen_spot_registrations_v1') {
          this.loadLocalSpotsFallback();
          this.updateViews();
        }
      });
      // 2秒ごとの安全ポーリング
      setInterval(() => {
        const beforeLen = this.data.networkSpots.length;
        this.loadLocalSpotsFallback();
        if (this.data.networkSpots.length !== beforeLen) {
          this.updateViews();
        }
      }, 2000);
    },

    getDb() {
      if (window.GoenFirebase && window.GoenFirebase.db) return window.GoenFirebase.db;
      if (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function') return firebase.firestore();
      return null;
    },

    initFirebaseListeners() {
      const db = this.getDb();
      if (!db) {
        if (window.GoenFirebase && typeof window.GoenFirebase.onReady === 'function') {
          window.GoenFirebase.onReady(() => this.initFirebaseListeners());
        } else {
          setTimeout(() => this.initFirebaseListeners(), 800);
        }
        return;
      }

      if (this.isListening) return;
      this.isListening = true;

      const setCloudBadge = (online) => {
        const badge = document.getElementById('cloud-master-sync-badge');
        if (badge) {
          badge.innerHTML = online 
            ? '<span style="color:#10b981;">●</span> Firebase 本番リアルタイム接続中 (goengirl-95ce6 / Blaze)' 
            : '<span style="color:#f59e0b;">●</span> 接続待機中...';
        }
      };
      setCloudBadge(true);

      // 1. 導入企業 本申し込み
      db.collection('shared_applications').onSnapshot((snap) => {
        const list = [];
        snap.forEach(doc => {
          list.push({ docId: doc.id, ...doc.data() });
        });
        this.data.applications = list;
        this.updateViews();
      }, err => console.warn('applications sync err:', err.message));

      // 2. 近隣店舗・紹介先施設（masterメタデータドキュメントは施設ではないため除外）
      db.collection('shared_network_spots').onSnapshot((snap) => {
        const list = [];
        snap.forEach(doc => {
          if (doc.id === 'master') {
            const deleted = doc.data().deleted_ids || [];
            if (typeof recordDeletedSpotId === 'function') deleted.forEach(recordDeletedSpotId);
            return;
          }
          list.push({ docId: doc.id, ...doc.data() });
        });
        this.data.networkSpots = list;
        this.loadLocalSpotsFallback();
        this.updateViews();
      }, err => console.warn('spots sync err:', err.message));

      // 3. 自治体声優
      db.collection('shared_voice_talents').onSnapshot((snap) => {
        const list = [];
        snap.forEach(doc => {
          list.push({ docId: doc.id, ...doc.data() });
        });
        this.data.voiceTalents = list;
        this.updateViews();
      }, err => console.warn('voice sync err:', err.message));

      // 4. イラストレーター & 納品
      db.collection('shared_illustrators').onSnapshot((snap) => {
        const list = [];
        snap.forEach(doc => {
          list.push({ docId: doc.id, ...doc.data() });
        });
        this.data.illustrators = list;
        this.updateViews();
      }, err => console.warn('illustrators sync err:', err.message));

      db.collection('shared_illustrator_submissions').onSnapshot((snap) => {
        const list = [];
        snap.forEach(doc => {
          list.push({ docId: doc.id, ...doc.data() });
        });
        this.data.submissions = list;
        this.updateViews();
      }, err => console.warn('submissions sync err:', err.message));

      // 5. 会員・ファン
      db.collection('members').onSnapshot((snap) => {
        const list = [];
        snap.forEach(doc => {
          list.push({ docId: doc.id, ...doc.data() });
        });
        this.data.members = list;
        this.updateViews();
      }, err => console.warn('members sync err:', err.message));
    },

    /**
     * 売上・収益リアルタイム集計（B2B企業売上 ＆ B2C会員売上）
     */
    calculateSales() {
      const companies = (typeof store !== 'undefined' && store.data && Array.isArray(store.data.companies)) 
        ? store.data.companies 
        : [];

      const companyCount = companies.length;
      let panelSales = 0;
      let goodsSales = 0;
      let videoSales = 0;

      companies.forEach(c => {
        // 等身大パネル売上（税込165,000円）
        const pFeeTax = c.panelFeeTax !== undefined ? c.panelFeeTax : (c.panelFee !== undefined ? Math.round(c.panelFee * 1.1) : 165000);
        panelSales += pFeeTax;

        // グッズ売上（税込55,000円）
        if (c.goodsEnabled !== false) {
          const gFeeTax = c.goodsAmountTax !== undefined ? c.goodsAmountTax : 55000;
          goodsSales += gFeeTax;
        }

        // 動画制作売上（一括110,000円または月11,000円×12=132,000円）
        if (c.snsEnabled !== false) {
          if (c.snsBillingType === '一括清算') {
            videoSales += 110000;
          } else {
            const mTax = c.monthlyFeeTax !== undefined ? c.monthlyFeeTax : 11000;
            videoSales += mTax * 12;
          }
        }
      });

      const b2bTotalSales = panelSales + goodsSales + videoSales;

      // ファン・会員集計
      let freeMembers = 0;
      let supporterMembers = 0; // 月額480円
      let cocreationMembers = 0; // 月額980円

      const membersList = this.data.members.length > 0 
        ? this.data.members 
        : ((typeof store !== 'undefined' && store.data && Array.isArray(store.data.members)) ? store.data.members : []);

      membersList.forEach(m => {
        const plan = (m.membership_plan || m.plan || 'free').toLowerCase();
        if (plan.includes('cocreation') || plan.includes('980') || plan.includes('共創') || plan.includes('vip')) {
          cocreationMembers++;
        } else if (plan.includes('supporter') || plan.includes('480') || plan.includes('応援')) {
          supporterMembers++;
        } else {
          freeMembers++;
        }
      });

      const supporterMonthlySales = supporterMembers * 480;
      const supporterAnnualSales = supporterMonthlySales * 12;

      const cocreationMonthlySales = cocreationMembers * 980;
      const cocreationAnnualSales = cocreationMonthlySales * 12;

      const b2cMonthlyTotal = supporterMonthlySales + cocreationMonthlySales;
      const b2cAnnualTotal = supporterAnnualSales + cocreationAnnualSales;

      const grandTotalSales = b2bTotalSales + b2cAnnualTotal;

      return {
        companyCount,
        panelSales,
        goodsSales,
        videoSales,
        b2bTotalSales,
        freeMembers,
        supporterMembers,
        supporterMonthlySales,
        supporterAnnualSales,
        cocreationMembers,
        cocreationMonthlySales,
        cocreationAnnualSales,
        b2cMonthlyTotal,
        b2cAnnualTotal,
        grandTotalSales,
        companies,
        membersList
      };
    },

    updateViews() {
      this.renderSummary();
      this.renderTable();
    },

    renderSummary() {
      const sales = this.calculateSales();

      const appCount = this.data.applications.length;
      const spotCount = this.data.networkSpots.length;
      const voiceCount = this.data.voiceTalents.length;
      const illCount = this.data.illustrators.length;
      const subCount = this.data.submissions.length;
      const memCount = sales.membersList.length;
      const totalCount = appCount + spotCount + voiceCount + illCount + subCount + memCount;

      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };

      // 基本件数サマリー
      setTxt('cloud-kpi-total', totalCount.toLocaleString() + ' 件');
      setTxt('cloud-kpi-apps', appCount.toLocaleString() + ' 社');
      setTxt('cloud-kpi-spots', spotCount.toLocaleString() + ' 施設');
      setTxt('cloud-kpi-voice', voiceCount.toLocaleString() + ' 名');
      setTxt('cloud-kpi-illustrators', `${illCount} 名 (${subCount}作)`);
      setTxt('cloud-kpi-members', memCount.toLocaleString() + ' 名');

      // 💰 売上サマリー描画
      setTxt('sales-kpi-companies', sales.companyCount.toLocaleString() + ' 店舗');
      setTxt('sales-kpi-panel', '¥' + sales.panelSales.toLocaleString());
      setTxt('sales-kpi-goods', '¥' + sales.goodsSales.toLocaleString());
      setTxt('sales-kpi-video', '¥' + sales.videoSales.toLocaleString());
      setTxt('sales-kpi-b2b-total', '¥' + sales.b2bTotalSales.toLocaleString());

      setTxt('sales-kpi-free-members', sales.freeMembers.toLocaleString() + ' 名');
      setTxt('sales-kpi-supporter-members', sales.supporterMembers.toLocaleString() + ' 名');
      setTxt('sales-kpi-supporter-sales', '¥' + sales.supporterMonthlySales.toLocaleString() + '/月');
      setTxt('sales-kpi-cocreation-members', sales.cocreationMembers.toLocaleString() + ' 名');
      setTxt('sales-kpi-cocreation-sales', '¥' + sales.cocreationMonthlySales.toLocaleString() + '/月');
      setTxt('sales-kpi-b2c-monthly-total', '¥' + sales.b2cMonthlyTotal.toLocaleString() + '/月');

      setTxt('sales-kpi-grand-total', '¥' + sales.grandTotalSales.toLocaleString());
    },

    getFlattenedItems() {
      const items = [];
      const sales = this.calculateSales();

      // 💰 売上データ（企業ごと）
      sales.companies.forEach(c => {
        const pFeeTax = c.panelFeeTax !== undefined ? c.panelFeeTax : 165000;
        const gFeeTax = c.goodsEnabled !== false ? (c.goodsAmountTax !== undefined ? c.goodsAmountTax : 55000) : 0;
        const vFeeTax = c.snsEnabled !== false ? (c.snsBillingType === '一括清算' ? 110000 : (c.monthlyFeeTax ? c.monthlyFeeTax * 12 : 132000)) : 0;
        const total = pFeeTax + gFeeTax + vFeeTax;

        items.push({
          category: 'sales',
          categoryLabel: '💰 企業売上データ',
          id: c.id || 'COMP_' + (c.name || '').slice(0, 3),
          title: `${c.name}（売上: ¥${total.toLocaleString()}）`,
          subInfo: `パネル: ¥${pFeeTax.toLocaleString()} / グッズ: ¥${gFeeTax.toLocaleString()} / 動画制作: ¥${vFeeTax.toLocaleString()}`,
          status: '契約中 / 課金稼働',
          timestamp: c.contractDate || c.registeredAt || '-',
          details: `代表: ${c.representative || '-'} / 所在地: ${c.address || '-'} / 導入ガール: ${c.character || '狩野みるく'} / プラン: ${c.plan || '標準'}`,
          jumpTab: 'companies'
        });
      });

      // 導入企業本申込み
      this.data.applications.forEach(a => {
        const info = a.info || {};
        items.push({
          category: 'applications',
          categoryLabel: '🏢 導入企業本申込',
          id: a.docId || info.id || 'APP_' + (a.submittedAt || '').slice(-6),
          title: info.name || info.companyName || '（未入力企業）',
          subInfo: `代表: ${info.representative || info.contactName || '-'} / プラン: ${info.plan || '-'}`,
          status: info.status || '本申込み受付',
          timestamp: a.submittedAt || a.createdAt || '-',
          details: `電話: ${info.phone || '-'} / 〒: ${info.address || '-'} / メール: ${info.email || '-'} / 希望キャラ: ${info.character || '-'}`,
          jumpTab: 'companies'
        });
      });

      // 近隣店舗・紹介先施設
      this.data.networkSpots.forEach(s => {
        if (!s || s.docId === 'master' || s.spot_id === 'master' || (!s.name && !s.spot_id)) return;
        items.push({
          category: 'spots',
          categoryLabel: '🏪 近隣店舗・紹介先',
          id: s.docId || s.spot_id || 'SPOT_' + (s.updated_at || '').slice(-6),
          title: s.name || '（未登録施設）',
          subInfo: `地域: ${s.region_id || s.pref_code || '那須塩原'} / カテゴリ: ${s.category || '体験'}`,
          status: s.is_video_ready ? '動画制作許可済' : (s.network_status || '承諾受付中'),
          timestamp: s.updated_at || s.created_at || '-',
          details: `住所: ${s.address || '-'} / 担当: ${s.contact_person_name || '-'} (${s.contact_phone || '-'})`,
          jumpTab: 'goen-network'
        });
      });

      // 自治体声優
      this.data.voiceTalents.forEach(v => {
        const audios = v.audios || {};
        const recordedCount = Object.keys(audios).filter(k => audios[k] && audios[k].url).length;
        items.push({
          category: 'voice',
          categoryLabel: '🎙️ 自治体声優',
          id: v.docId || v.talentId || 'TALENT_' + (v.submittedAt || '').slice(-6),
          title: v.name || '（未登録声優）',
          subInfo: `希望自治体: ${v.prefecture || ''} ${v.municipality || '栃木県那須塩原市'} / 収録数: ${recordedCount}/4 音声`,
          status: v.status || (recordedCount >= 4 ? '審査待ち' : '録音進行中'),
          timestamp: v.submittedAt || v.updatedAt || '-',
          details: `メール: ${v.email || '-'} / 年代: ${v.ageGroup || '-'} / AI学習同意: ${v.aiTermsAgreed ? '同意済' : '未同意'}`,
          jumpTab: 'voice-talents'
        });
      });

      // イラストレーター
      this.data.illustrators.forEach(i => {
        items.push({
          category: 'illustrators',
          categoryLabel: '🎨 公認イラストレーター',
          id: i.docId || i.id || 'ILL_' + (i.registeredAt || '').slice(-6),
          title: i.penName || i.name || '（クリエイター）',
          subInfo: `担当地域: ${i.region || '那須エリア'} / スタイル: ${i.style || 'アニメ調'}`,
          status: i.status || '公認登録済',
          timestamp: i.registeredAt || i.updatedAt || '-',
          details: `SNS: ${i.portfolio || i.twitter || '-'} / 口座: ${i.bankInfo ? '登録済' : '未登録'}`,
          jumpTab: 'illustrators'
        });
      });

      // イラスト納品物
      this.data.submissions.forEach(sub => {
        items.push({
          category: 'illustrators',
          categoryLabel: '🎨 イラスト納品作品',
          id: sub.docId || sub.submissionId || 'SUB_' + (sub.submittedAt || '').slice(-6),
          title: sub.title || `納品: ${sub.characterName || '狩野みるく'} (${sub.costumeName || '専用衣装'})`,
          subInfo: `絵師ID: ${sub.illustratorId || '-'} / フェーズ: ${sub.stage || 'ラフ'}`,
          status: sub.status || '検収中',
          timestamp: sub.submittedAt || '-',
          details: `納品形式: ${sub.fileType || '画像'} / 差戻しコメント: ${sub.feedbackComment || 'なし'}`,
          jumpTab: 'illustrators'
        });
      });

      // 一般会員・ファン
      sales.membersList.forEach(m => {
        const plan = (m.membership_plan || m.plan || 'free').toLowerCase();
        let planLabel = '無料会員 (¥0)';
        if (plan.includes('cocreation') || plan.includes('980') || plan.includes('共創')) {
          planLabel = '共創会員 (月額¥980)';
        } else if (plan.includes('supporter') || plan.includes('480') || plan.includes('応援')) {
          planLabel = '応援会員 (月額¥480)';
        }

        items.push({
          category: 'members',
          categoryLabel: '👥 一般会員・ファン',
          id: m.docId || m.uid || m.id || 'MEM_' + (m.created_at || '').slice(-6),
          title: `${m.nickname || '（ニックネーム未設定）'} [${planLabel}]`,
          subInfo: `推し: ${m.oshi_girl || '狩野みるく'} / 課金プラン: ${planLabel}`,
          status: 'アクティブ会員',
          timestamp: m.created_at || m.updated_at || m.registeredAt || '-',
          details: `メール: ${m.email || '-'} / 登録日時: ${m.created_at || m.registeredAt || '-'}`,
          jumpTab: 'analytics'
        });
      });

      // 最新日時順にソート
      items.sort((a, b) => {
        const timeA = new Date(a.timestamp).getTime() || 0;
        const timeB = new Date(b.timestamp).getTime() || 0;
        return timeB - timeA;
      });

      return items;
    },

    renderTable() {
      const tbody = document.getElementById('cloud-data-tbody');
      if (!tbody) return;

      let items = this.getFlattenedItems();

      // フィルター適用
      if (this.activeFilter !== 'all') {
        items = items.filter(it => it.category === this.activeFilter);
      }

      // 検索クエリ適用
      if (this.searchQuery) {
        items = items.filter(it => {
          return it.title.toLowerCase().includes(this.searchQuery) ||
                 it.id.toLowerCase().includes(this.searchQuery) ||
                 it.subInfo.toLowerCase().includes(this.searchQuery) ||
                 it.details.toLowerCase().includes(this.searchQuery) ||
                 it.status.toLowerCase().includes(this.searchQuery);
        });
      }

      const countEl = document.getElementById('cloud-data-filtered-count');
      if (countEl) countEl.textContent = `${items.length} 件 表示中`;

      if (items.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align: center; padding: 48px 16px; color: #8993a4;">
              <div style="font-size: 32px; margin-bottom: 8px;">📭</div>
              <strong style="font-size: 14px; color: #42526e;">該当するクラウドデータはありません</strong>
              <p style="margin: 4px 0 0; font-size: 12px;">外部ポータル（声優・絵師・店舗・本申込・会員）から送信されると、ここに即座にリアルタイム表示されます。</p>
            </td>
          </tr>
        `;
        return;
      }

      tbody.innerHTML = items.map(it => {
        let badgeColor = '#0052cc';
        let badgeBg = '#deebff';
        if (it.category === 'sales') { badgeColor = '#b45309'; badgeBg = '#fef3c7'; }
        if (it.category === 'applications') { badgeColor = '#de350b'; badgeBg = '#ffebe6'; }
        if (it.category === 'spots') { badgeColor = '#00875a'; badgeBg = '#e3fcef'; }
        if (it.category === 'voice') { badgeColor = '#6554c0'; badgeBg = '#eae6ff'; }
        if (it.category === 'illustrators') { badgeColor = '#eb2f96'; badgeBg = '#fff0f6'; }
        if (it.category === 'members') { badgeColor = '#0284c7'; badgeBg = '#e0f2fe'; }

        return `
          <tr style="border-bottom: 1px solid #ebecf0; transition: background 0.15s;" onmouseover="this.style.background='#f9fafb'" onmouseout="this.style.background='transparent'">
            <td style="padding: 12px 14px; white-space: nowrap;">
              <span style="background: ${badgeBg}; color: ${badgeColor}; font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 4px;">
                ${escapeHtml(it.categoryLabel)}
              </span>
            </td>
            <td style="padding: 12px 14px;">
              <strong style="font-size: 14px; color: #172b4d; display: block;">${escapeHtml(it.title)}</strong>
              <small style="color: #6b778c; font-size: 12px;">${escapeHtml(it.subInfo)}</small>
            </td>
            <td style="padding: 12px 14px; font-family: monospace; font-size: 11.5px; color: #505f79;">
              ${escapeHtml(it.id)}
            </td>
            <td style="padding: 12px 14px; font-size: 12px; color: #6b778c; white-space: nowrap;">
              ${formatTimestamp(it.timestamp)}
            </td>
            <td style="padding: 12px 14px;">
              <span style="background: #f4f5f7; border: 1px solid #dfe1e6; color: #344563; font-size: 11.5px; font-weight: 700; padding: 3px 8px; border-radius: 999px;">
                ${escapeHtml(it.status)}
              </span>
            </td>
            <td style="padding: 12px 14px; text-align: right; white-space: nowrap;">
              <button class="btn btn-sm btn-secondary" onclick="window.CloudDataManager.showDetailModal('${encodeURIComponent(JSON.stringify(it))}')" style="font-size: 11.5px; padding: 4px 10px; margin-right: 4px;">
                詳細 🔍
              </button>
              ${it.jumpTab ? `
                <button type="button" class="btn btn-sm btn-primary" onclick="window.CloudDataManager.openManageScreen('${escapeHtml(it.category)}', '${escapeHtml(it.id)}', '${escapeHtml(it.jumpTab)}')" style="font-size: 11.5px; padding: 4px 10px; margin-right: 4px;">
                  管理へ →
                </button>
              ` : ''}
              ${it.category !== 'sales' ? `
                <button class="btn btn-sm btn-danger" onclick="window.CloudDataManager.deleteCloudRecord('${it.category}', '${escapeHtml(it.id)}', '${escapeHtml(it.title)}')" style="font-size: 11.5px; padding: 4px 10px; background: #dc2626; color: #fff; border: none; border-radius: 4px; cursor: pointer;" title="Firestoreおよびローカルから完全削除">
                  削除 🗑️
                </button>
              ` : ''}
            </td>
          </tr>
        `;
      }).join('');
    },

    /**
     * クラウド上の不要ドキュメントおよびローカルキャッシュを完全に削除
     */
    async deleteCloudRecord(category, docId, title = '') {
      const displayName = title || docId;
      if (!confirm(`⚠️ クラウドデータ【${displayName}】（ID: ${docId}）をFirestoreおよび端末から完全に削除しますか？\n\n※この操作は取り消せません。クラウドデータベースから完全に消去されます。`)) {
        return;
      }

      const db = this.getDb();
      let collectionName = '';
      if (category === 'applications') collectionName = 'shared_applications';
      else if (category === 'spots') collectionName = 'shared_network_spots';
      else if (category === 'voice') collectionName = 'shared_voice_talents';
      else if (category === 'illustrators') collectionName = 'shared_illustrators';
      else if (category === 'members') collectionName = 'members';

      let firestoreDeleted = false;
      try {
        if (category === 'spots') {
          await window.deleteNetworkSpotsFromCloud([docId]);
          firestoreDeleted = true;
        } else if (db && collectionName) {
          await db.collection(collectionName).doc(docId).delete();
          firestoreDeleted = true;
          console.log(`[CloudDataManager] Firestore ${collectionName}/${docId} を完全削除しました`);
        }
      } catch (err) {
        console.warn(`[CloudDataManager] Firestore削除警告:`, err.message);
        if (category === 'spots') {
          alert('クラウドからの削除を完了できませんでした。再度削除してください。\n' + err.message);
          return;
        }
      }

      // カテゴリごとのローカルストレージ連動クリーンアップ
      if (category === 'spots') {
        if (typeof renderLocalRegisteredSpotsSection === 'function') renderLocalRegisteredSpotsSection();
      } else if (category === 'applications') {
        try {
          if (typeof store !== 'undefined' && store.data && Array.isArray(store.data.applications)) {
            store.data.applications = store.data.applications.filter(a => (a.docId || a.id) !== docId);
            store.save();
          }
        } catch (_) {}
      }

      // 内部データからも除外
      if (category === 'spots') {
        this.data.networkSpots = this.data.networkSpots.filter(s => (s.docId || s.spot_id) !== docId);
      } else if (category === 'applications') {
        this.data.applications = this.data.applications.filter(a => (a.docId || a.id) !== docId);
      } else if (category === 'voice') {
        this.data.voiceTalents = this.data.voiceTalents.filter(v => (v.docId || v.talentId) !== docId);
      } else if (category === 'illustrators') {
        this.data.illustrators = this.data.illustrators.filter(i => (i.docId || i.id) !== docId);
        this.data.submissions = this.data.submissions.filter(s => (s.docId || s.submissionId) !== docId);
      } else if (category === 'members') {
        this.data.members = this.data.members.filter(m => (m.docId || m.uid || m.id) !== docId);
      }

      this.updateViews();
      alert(`✅ 【${displayName}】をクラウドおよび端末から完全に削除しました！`);
    },

    /**
     * 重複しているサクセス研究社や不要なmasterドキュメント等を一括クリーンアップ
     */
    async cleanOrphanAndDuplicateRecords() {
      if (!confirm("🧹 クラウド上の未登録ドキュメント（master）や、同一店舗の古い重複テストデータを一括整理・クリーンアップしますか？\n\n※最新の正式レコード1件を残し、過去の重複分を整理します。")) {
        return;
      }
      const db = this.getDb();
      if (!db) {
        alert("Firestoreデータベースに接続されていません。");
        return;
      }

      let deletedCount = 0;

      // master の削除済みIDは復活防止に必要なため保持する。

      // 2. shared_network_spots 内の重複（同一名）整理
      try {
        const snap = await db.collection('shared_network_spots').get();
        const seenNames = new Map();
        const toDeleteDocs = [];

        snap.forEach(doc => {
          if (doc.id === 'master') return;
          const d = doc.data();
          const name = (d.name || '').trim();
          if (!name) {
            toDeleteDocs.push(doc.id); // 名無しのゴミデータを削除
            return;
          }

          if (seenNames.has(name)) {
            // 既に存在する場合は作成・更新日時を比較
            const existing = seenNames.get(name);
            const timeExisting = new Date(existing.data.updated_at || existing.data.created_at || 0).getTime();
            const timeCurrent = new Date(d.updated_at || d.created_at || 0).getTime();

            if (timeCurrent > timeExisting) {
              // 新しい方を残し、古い方を削除
              toDeleteDocs.push(existing.id);
              seenNames.set(name, { id: doc.id, data: d });
            } else {
              // 古い方を削除
              toDeleteDocs.push(doc.id);
            }
          } else {
            seenNames.set(name, { id: doc.id, data: d });
          }
        });

        if (toDeleteDocs.length > 0) {
          await window.deleteNetworkSpotsFromCloud(toDeleteDocs);
          deletedCount += toDeleteDocs.length;
        }
      } catch (err) {
        console.error("重複整理エラー:", err);
      }

      // ローカルストレージ側も重複排除
      try {
        const raw = localStorage.getItem('goen_spot_registrations_v1');
        if (raw) {
          const list = JSON.parse(raw);
          const uniqueList = [];
          const seen = new Set();
          // 最新順
          for (const item of list) {
            const name = (item.name || '').trim();
            if (name && !seen.has(name)) {
              seen.add(name);
              uniqueList.push(item);
            }
          }
          localStorage.setItem('goen_spot_registrations_v1', JSON.stringify(uniqueList));
        }
      } catch (_) {}

      this.updateViews();
      alert(`✅ クリーンアップが完了しました！\n計 ${deletedCount} 件の重複・不要ドキュメントをFirestoreクラウドから完全消去しました。`);
    },

    closeDetailModal() {
      const modal = document.getElementById('cloud-data-detail-modal');
      if (modal) {
        modal.style.display = 'none';
        modal.innerHTML = '';
        modal.remove();
      }
    },

    openManageScreen(category, id, jumpTab) {
      this.closeDetailModal();

      let targetTab = jumpTab || 'companies';
      if (category === 'sales' || category === 'applications' || targetTab === 'sales') {
        targetTab = 'companies';
      } else if (category === 'spots') {
        targetTab = 'goen-network';
      } else if (category === 'voice') {
        targetTab = 'voice-talents';
      } else if (category === 'illustrators') {
        targetTab = 'illustrators';
      } else if (category === 'members') {
        targetTab = 'analytics';
      }

      if (typeof window.switchAdminTab === 'function') {
        window.switchAdminTab(targetTab);
      } else {
        const navBtn = document.querySelector(`.nav-item[data-tab="${targetTab}"]`);
        if (navBtn) navBtn.click();
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    showDetailModal(encodedJson) {
      try {
        const item = JSON.parse(decodeURIComponent(encodedJson));

        // 🏪 近隣店舗・紹介先の場合は、専用の写真・公式URL・PR要望詳細モーダルを直接開く
        if (item.category === 'spots' && typeof window.openSpotDetailModalDirectInline === 'function') {
          window.openSpotDetailModalDirectInline(item.id || item.title);
          return;
        }

        let modal = document.getElementById('cloud-data-detail-modal');
        if (!modal) {
          modal = document.createElement('div');
          modal.id = 'cloud-data-detail-modal';
          document.body.appendChild(modal);
        }

        const headingMap = {
          sales: '🏢 参加企業・売上内訳の詳細',
          applications: '🏢 導入企業 本申し込み詳細',
          spots: '🏪 紹介先企業・店舗の登録詳細',
          voice: '🎙️ 自治体声優 登録データの詳細',
          illustrators: '🎨 公認イラストレーター・作品の詳細',
          members: '👥 一般会員・ファン登録データの詳細'
        };
        const modalHeading = headingMap[item.category] || '📄 登録データの詳細';

        const manageBtnLabelMap = {
          sales: '🏢 登録企業・店舗管理を開く →',
          applications: '🏢 登録企業・店舗管理を開く →',
          spots: '🤝 近隣店舗・紹介先管理を開く →',
          voice: '🎙️ 声優・音声登録管理を開く →',
          illustrators: '🎨 イラストレーター管理を開く →',
          members: '👥 会員・ファン分析を開く →'
        };
        const manageBtnLabel = manageBtnLabelMap[item.category] || '個別管理画面を開く →';

        modal.style.cssText = 'position:fixed; inset:0; top:0; left:0; width:100vw; height:100vh; background:rgba(9,30,66,0.72); backdrop-filter:blur(3px); z-index:9999999; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box;';
        modal.onclick = (e) => {
          if (e.target === modal) this.closeDetailModal();
        };

        modal.innerHTML = `
          <div style="background:#ffffff; border-radius:14px; width:100%; max-width:620px; max-height:90vh; overflow-y:auto; box-shadow:0 20px 50px rgba(0,0,0,0.35); padding:24px; position:relative;">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #ebecf0; padding-bottom:12px; margin-bottom:16px;">
              <h3 style="margin:0; font-size:18px; font-weight:800; color:#172b4d;">${escapeHtml(modalHeading)}</h3>
              <button type="button" style="background:#f1f5f9; border:none; width:34px; height:34px; border-radius:999px; font-size:18px; font-weight:800; color:#334155; cursor:pointer;" onclick="window.CloudDataManager.closeDetailModal()">✕</button>
            </div>
            <div style="background:#f0f7ff; border:1px solid #b3d4ff; padding:12px 16px; border-radius:8px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div>
                <div style="font-size:11.5px; color:#475569; margin-bottom:2px;">データ区分</div>
                <strong style="font-size:15px; color:#0052cc;">${escapeHtml(item.categoryLabel)}</strong>
              </div>
              <span style="background:#e3fcef; color:#006644; font-size:12px; font-weight:800; padding:4px 10px; border-radius:999px;">${escapeHtml(item.status)}</span>
            </div>
            <table style="width:100%; font-size:13.5px; border-collapse:collapse; margin-bottom:22px;">
              <tr style="border-bottom:1px solid #ebecf0;">
                <th style="text-align:left; padding:10px 8px; width:32%; color:#475569;">名称 / タイトル</th>
                <td style="padding:10px 8px; font-weight:800; color:#0f172a;">${escapeHtml(item.title)}</td>
              </tr>
              <tr style="border-bottom:1px solid #ebecf0;">
                <th style="text-align:left; padding:10px 8px; color:#475569;">管理ID</th>
                <td style="padding:10px 8px; font-family:monospace; color:#334155;">${escapeHtml(item.id)}</td>
              </tr>
              <tr style="border-bottom:1px solid #ebecf0;">
                <th style="text-align:left; padding:10px 8px; color:#475569;">登録・契約日</th>
                <td style="padding:10px 8px; color:#334155;">${escapeHtml(formatTimestamp(item.timestamp))}</td>
              </tr>
              <tr style="border-bottom:1px solid #ebecf0;">
                <th style="text-align:left; padding:10px 8px; color:#475569;">内訳・概要</th>
                <td style="padding:10px 8px; font-weight:700; color:#1e293b;">${escapeHtml(item.subInfo)}</td>
              </tr>
              <tr>
                <th style="text-align:left; padding:10px 8px; color:#475569;">登録情報</th>
                <td style="padding:10px 8px; line-height:1.65; color:#1e293b;">${escapeHtml(item.details)}</td>
              </tr>
            </table>
            <div style="display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap; border-top:1px solid #ebecf0; padding-top:16px;">
              <button type="button" class="btn btn-secondary" onclick="window.CloudDataManager.closeDetailModal()" style="font-weight:700; padding:8px 18px;">閉じる</button>
              ${item.category === 'sales' && typeof window.editCompany === 'function' ? `
                <button type="button" class="btn btn-secondary" onclick="window.CloudDataManager.closeDetailModal(); window.editCompany('${escapeHtml(item.id)}');" style="font-weight:800; background:#e0f2fe; color:#0369a1; border:1px solid #7dd3fc; padding:8px 16px;">
                  ✏️ この企業の登録情報を編集
                </button>
              ` : ''}
              <button type="button" class="btn btn-primary" onclick="window.CloudDataManager.openManageScreen('${escapeHtml(item.category)}', '${escapeHtml(item.id)}', '${escapeHtml(item.jumpTab)}')" style="font-weight:800; padding:8px 18px;">
                ${escapeHtml(manageBtnLabel)}
              </button>
            </div>
          </div>
        `;
      } catch (e) {
        console.error('showDetailModal error:', e);
      }
    },

    exportCurrentDataToCsv() {
      const items = this.getFlattenedItems();
      if (items.length === 0) {
        alert('エクスポート対象のデータがありません。');
        return;
      }

      const headers = ['カテゴリー', 'ID', '名称/タイトル', 'ステータス', '登録更新日時', '概要・売上内訳', '詳細情報'];
      const rows = items.map(it => [
        it.categoryLabel,
        it.id,
        it.title,
        it.status,
        it.timestamp,
        it.subInfo,
        it.details
      ]);

      let csvContent = '\uFEFF'; // UTF-8 BOM
      csvContent += headers.map(h => `"${(h || '').replace(/"/g, '""')}"`).join(',') + '\r\n';
      rows.forEach(r => {
        csvContent += r.map(c => `"${String(c || '').replace(/"/g, '""')}"`).join(',') + '\r\n';
      });

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `goengirl_cloud_master_with_sales_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatTimestamp(ts) {
    if (!ts || ts === '-') return '-';
    try {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return ts;
      return `${d.getFullYear()}/${(d.getMonth() + 1).toString().padStart(2, '0')}/${d.getDate().toString().padStart(2, '0')} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    } catch (_) {
      return ts;
    }
  }

  window.CloudDataManager = CloudDataManager;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => CloudDataManager.init());
  } else {
    CloudDataManager.init();
  }

})(typeof window !== 'undefined' ? window : global);
