const fs = require('fs');
const path = require('path');

const targetPath = path.join(__dirname, '../admin/js/video_constants.js');
let content = fs.readFileSync(targetPath, 'utf8');

const codeToAdd = `
  generateAutoMonthlyPipeline(storeId = "C001", storeName = "那須ミッドシティホテル") {
    const currentMonth = new Date().toISOString().slice(0, 7);
    const [year, month] = currentMonth.split("-");

    if (!this.data.projects) this.data.projects = [];

    const binding = (typeof CHARACTER_BINDINGS !== "undefined" && CHARACTER_BINDINGS[storeId]) || {
      store_id: storeId,
      store_name: storeName,
      character_id: "CHAR_MILK",
      character_name: "狩野みるく",
      costume_id: "COSTUME_C001_UNIFORM",
      costume_name: "ホテル制服コラボ衣装"
    };

    const newProjects = [
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_01",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 1,
        type: "self",
        theme_category: "人気の商品・料理・客室・プラン",
        title: "朝食ビュッフェの特製フレンチトースト＆那須高原モーニング",
        hook_3sec: "那須に来たら絶対食べてほしい、ホテルの朝食フレンチトースト知ってる？",
        script_summary: "那須高原の新鮮なミルクと発酵バターをたっぷり染み込ませた特製フレンチトースト。朝の贅沢なひとときを専属キャラクターがお届けします。",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      },
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_02",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 2,
        type: "self",
        theme_category: "初めて訪れる人が楽しめること",
        title: "新幹線から徒歩3分！手ぶらで快適な那須観光拠点ステイ",
        hook_3sec: "新幹線を降りたら目の前！手ぶらで観光できる便利なホテルって？",
        script_summary: "那須塩原駅西口からわずか徒歩3分。無料Wi-Fi・広々客室・レンタカー手配もスムーズな観光拠点の魅力を分かりやすく案内。",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      },
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_03",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 3,
        type: "spot",
        target_spot: "那須高原 南ヶ丘牧場",
        theme_category: "ここでしかできない体験",
        title: "ホテルから車で15分！南ヶ丘牧場の濃厚ガーンジィ牛ソフトクリーム",
        hook_3sec: "ホテルからドライブ15分！日本に0.5%しかいない幻の牛のミルクって？",
        script_summary: "提携ホテルからアクセス抜群の南ヶ丘牧場。入場無料で楽しめる動物ふれあいと、超濃厚なガーンジィ牛プレミアムソフトをご紹介！",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      },
      {
        project_id: "PROJ_" + year + month + "_" + storeId + "_04",
        store_id: storeId,
        store_name: storeName,
        month: currentMonth,
        slot_no: 4,
        type: "spot",
        target_spot: "1988 CAFE SHOZO",
        theme_category: "スタッフのおすすめ",
        title: "黒磯の街歩き定番！カフェ文化の聖地 SHOZO COFFEE 散歩案内",
        hook_3sec: "地元スタッフが本気でおすすめする、那須・黒磯のカフェの聖地ってどこ？",
        script_summary: "那須塩原駅から1駅の黒磯エリア。自家焙煎の豊かな珈琲アロマと焼き立てスコーンが評判の全国的人気カフェへご案内。",
        character_id: binding.character_id,
        character_name: binding.character_name,
        costume_id: binding.costume_id,
        video_url: "../assets/karino-milk-sample-web.mp4",
        delivery_type: "PREVIEW_DEMO",
        is_demo_delivery: true,
        status: "店舗確認待ち",
        created_at: new Date().toISOString()
      }
    ];

    this.data.projects = this.data.projects.filter(p => p.store_id !== storeId || p.month !== currentMonth);
    this.data.projects.unshift(...newProjects);
    this.save(this.data);
    this.addAuditLog("全自動パイプライン実行", "[" + storeName + "] の月間4本動画をAI企画相談〜確認用SAMPLE動画まで全自動生成完了");
    return newProjects;
  }

  simulateAutoApprove72h(storeId = "ALL") {
    let count = 0;
    (this.data.projects || []).forEach(p => {
      if ((storeId === "ALL" || p.store_id === storeId) && (p.status === "店舗確認待ち" || p.status === "運営確認待ち")) {
        p.status = "納品済み";
        p.delivery_type = "FINAL_DELIVERY";
        p.is_demo_delivery = false;
        p.delivery_date = new Date().toISOString().split("T")[0];
        count++;
      }
    });
    this.save(this.data);
    this.addAuditLog("72h自動承認実行", count + "件の動画を72時間タイムアウトとして自動本納品へ昇格");
    return count;
  }
`;

if (!content.includes('generateAutoMonthlyPipeline')) {
  content = content.replace(/(addAuditLog[\s\S]*?this\.save\(this\.data\);\s*\})([\s\r\n]*\}\s*[\s\r\n]*if \(typeof window)/, '$1\n' + codeToAdd + '\n}\n\nif (typeof window');
  fs.writeFileSync(targetPath, content, 'utf8');
  console.log('Successfully updated video_constants.js');
} else {
  console.log('Already includes generateAutoMonthlyPipeline');
}
