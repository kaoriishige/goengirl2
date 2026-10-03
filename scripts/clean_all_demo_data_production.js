const fs = require('fs');
const path = require('path');

console.log('=== Cleaning all demo / sample data for Production ===');

// 1. admin/js/video_constants.js
const videoConstantsPath = path.join(__dirname, '../admin/js/video_constants.js');
let videoConstants = fs.readFileSync(videoConstantsPath, 'utf8');

// Replace APPROVED_SPOTS_MASTER with empty array
videoConstants = videoConstants.replace(/const APPROVED_SPOTS_MASTER = \[[\s\S]*?\];\s*\/\/\s*初期12本/, 'const APPROVED_SPOTS_MASTER = [];\n\n// 初期12本');
// Replace spots in initial object
videoConstants = videoConstants.replace(/spots:\s*APPROVED_SPOTS_MASTER,/, 'spots: [],');

// Update load() to completely purge demo projects and spots
const oldLoadRegex = /load\(\) \{[\s\S]*?return initial;\s*\}/;
const newLoadCode = `load() {
    try {
      const raw = localStorage.getItem(VIDEO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed) {
          // 例題・仮プロジェクトおよび仮スポットを完全排除
          parsed.projects = (parsed.projects || []).filter(p => p && p.project_id && !p.project_id.startsWith("PROJ_202609_") && !p.store_name?.includes("那須ミッドシティ") && !p.store_name?.includes("高福寺") && !p.store_name?.includes("法輪寺"));
          parsed.spots = (parsed.spots || []).filter(s => s && !s.spot_id?.startsWith("SPOT_0") && !s.name?.includes("柏屋") && !s.name?.includes("ベルフルール") && !s.name?.includes("黒磯ブロートハイム") && !s.name?.includes("吉岡食品"));
          localStorage.setItem(VIDEO_STORAGE_KEY, JSON.stringify(parsed));
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed to load video production DB:", e);
    }

    const initial = {
      projects: [],
      spots: [],
      costumes: typeof COSTUME_MASTER !== 'undefined' ? COSTUME_MASTER : {},
      bindings: typeof CHARACTER_BINDINGS !== 'undefined' ? CHARACTER_BINDINGS : {},
      characters: typeof CHARACTER_MASTER !== 'undefined' ? CHARACTER_MASTER : {},
      metrics: {
        total_contract_stores: 0,
        target_monthly_videos: 0,
        completed_videos: 0,
        review_pending: 0,
        in_production: 0,
        api_cost_jpy: 0,
        cost_per_video_jpy: 0
      },
      audit_logs: []
    };
    return initial;
  }`;

videoConstants = videoConstants.replace(oldLoadRegex, newLoadCode);
fs.writeFileSync(videoConstantsPath, videoConstants, 'utf8');
console.log('✓ Cleaned demo spots and projects in admin/js/video_constants.js');


// 2. admin/js/character_binding.js
const characterBindingPath = path.join(__dirname, '../admin/js/character_binding.js');
let charBinding = fs.readFileSync(characterBindingPath, 'utf8');

// Empty COSTUME_MASTER and CHARACTER_BINDINGS demo entries
const oldCostumeRegex = /const COSTUME_MASTER = \{[\s\S]*?\};\s*const CHARACTER_BINDINGS = \{[\s\S]*?\};/;
const newCostumeCode = `// 本番用衣装マスター（初期状態：店舗契約・衣装制作承認時に動的登録）
const COSTUME_MASTER = {};

// 本番用キャラクターバインディング台帳（初期状態：店舗申込・契約確定時に動的登録）
const CHARACTER_BINDINGS = {};`;

charBinding = charBinding.replace(oldCostumeRegex, newCostumeCode);
fs.writeFileSync(characterBindingPath, charBinding, 'utf8');
console.log('✓ Cleaned demo bindings in admin/js/character_binding.js');


// 3. admin/js/video_manager.js
const videoManagerPath = path.join(__dirname, '../admin/js/video_manager.js');
let videoManager = fs.readFileSync(videoManagerPath, 'utf8');

// Replace "那須ミッドシティホテルからの移動" with "店舗からの移動"
videoManager = videoManager.replace(/<th>那須ミッドシティホテルからの移動<\/th>/g, '<th>店舗からの移動<\/th>');

// Replace Spots Table empty message
const oldSpotsEmptyRegex = /<tbody>[\s\S]*?\$\{spots\.map[\s\S]*?<\/tbody>/;
const newSpotsTableBody = `<tbody>
            \${spots.length === 0 ? \`
              <tr>
                <td colspan="7" style="text-align:center; padding:32px; color:#6b778c;">
                  現在、登録済みの他施設紹介先はありません。「ご縁ネットワーク」より近隣施設を招待・推薦してください。
                </td>
              </tr>
            \` : spots.map(s => \`
              <tr>
                <td><strong>\${escapeHtml(s.name)}</strong></td>
                <td>\${escapeHtml(s.region_name)}</td>
                <td>\${escapeHtml(s.category)}</td>
                <td>\${escapeHtml(s.distance_from_c001 || '近隣')}</td>
                <td><small style="color:#555;">\${escapeHtml(s.experience)}</small></td>
                <td><span class="badge badge-success">\${escapeHtml(s.permission_status)}</span></td>
                <td><span class="badge badge-info">\${s.past_featured_count || 0}回紹介済</span></td>
              </tr>
            \`).join("")}
          </tbody>`;

videoManager = videoManager.replace(oldSpotsEmptyRegex, newSpotsTableBody);
fs.writeFileSync(videoManagerPath, videoManager, 'utf8');
console.log('✓ Cleaned demo headers in admin/js/video_manager.js');


// 4. admin/index.html
const adminHtmlPath = path.join(__dirname, '../admin/index.html');
let adminHtml = fs.readFileSync(adminHtmlPath, 'utf8');

// Remove facilityStaff_C001 dropdown option
adminHtml = adminHtml.replace(/<option value="facilityStaff_C001">.*?<\/option>/g, '');

// Update script cache busters
adminHtml = adminHtml.replace(/js\/video_manager\.js(\?v=[^"]*)?/g, 'js/video_manager.js?v=20261003_prod_clean');
adminHtml = adminHtml.replace(/js\/video_constants\.js(\?v=[^"]*)?/g, 'js/video_constants.js?v=20261003_prod_clean');
adminHtml = adminHtml.replace(/js\/character_binding\.js(\?v=[^"]*)?/g, 'js/character_binding.js?v=20261003_prod_clean');
adminHtml = adminHtml.replace(/provider\.js(\?v=[^"]*)?/g, 'provider.js?v=20261003_prod_clean');

fs.writeFileSync(adminHtmlPath, adminHtml, 'utf8');
console.log('✓ Updated admin/index.html with production clean scripts and removed demo dropdowns');


console.log('=== All demo / sample data successfully purged! ===');
