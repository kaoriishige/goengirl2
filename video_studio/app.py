"""
ご縁ガール AIショート動画自動制作スタジオ (Streamlit GUI版)
全国1,000店舗・月4,000本動画制作 事前手動テストコンソール
"""

import os
import sys
from pathlib import Path
import streamlit as st
from PIL import Image

# パス追加
CURRENT_DIR = Path(__file__).resolve().parent
BASE_DIR = CURRENT_DIR.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from video_studio.config import (
    CHARACTERS, DEFAULT_BACKGROUND_SAMPLES, OPENAI_API_KEY,
    DELIVERABLES_DIR, SCRATCH_DIR
)
from video_studio.script_generator import generate_video_script
from video_studio.sns_generator import generate_sns_metadata, format_sns_post_text
from video_studio.image_compositor import compose_scene_image
from video_studio.pipeline import VideoProductionPipeline

# ページ設定
st.set_page_config(
    page_title="ご縁ガール AIショート動画自動制作スタジオ",
    page_icon="🎬",
    layout="wide",
    initial_sidebar_state="expanded"
)

# カスタムスタイル
st.markdown("""
<style>
    .main-header {
        background: linear-gradient(135deg, #090d16 0%, #1e1b4b 50%, #311042 100%);
        padding: 24px;
        border-radius: 12px;
        border: 1px solid #374151;
        margin-bottom: 24px;
        color: white;
    }
    .main-title {
        font-size: 26px;
        font-weight: 800;
        background: linear-gradient(135deg, #60a5fa, #f472b6);
        -webkit-background-clip: text;
        -webkit-text-fill-color: transparent;
        margin-bottom: 8px;
    }
    .badge-tag {
        display: inline-block;
        background: rgba(0, 230, 118, 0.15);
        color: #00e676;
        border: 1px solid #00e676;
        padding: 2px 10px;
        border-radius: 20px;
        font-size: 12px;
        font-weight: bold;
    }
    .stCard {
        background: #111827;
        border: 1px solid #1f2937;
        padding: 16px;
        border-radius: 10px;
        margin-bottom: 16px;
    }
</style>
""", unsafe_allow_html=True)

# セッション状態の初期化
if "script_data" not in st.session_state:
    st.session_state.script_data = None
if "sns_data" not in st.session_state:
    st.session_state.sns_data = None
if "composed_images" not in st.session_state:
    st.session_state.composed_images = []
if "package_result" not in st.session_state:
    st.session_state.package_result = None

# ヘッダー表示
st.markdown("""
<div class="main-header">
    <div style="display: flex; justify-content: space-between; align-items: center;">
        <div>
            <div class="badge-tag">全国1,000店舗対応・月4,000本制作パイプライン</div>
            <div class="main-title">🎬 ご縁ガール AIショート動画自動制作スタジオ</div>
            <div style="color: #9ca3af; font-size: 13px;">
                ①AI台本生成(冒頭2秒フック) ➔ ②SNS最適化 ➔ ③9:16画像合成(セーフゾーン) ➔ ④10秒動画化・音声・結合 ➔ ⑤完全納品パッケージ
            </div>
        </div>
        <div style="text-align: right;">
            <div style="font-size: 12px; color: #cbd5e1;">制作原価最適化モデル</div>
            <div style="font-size: 20px; font-weight: 800; color: #ffb800;">約 28 円 / 本</div>
        </div>
    </div>
</div>
""", unsafe_allow_html=True)

# サイドバー: 設定
st.sidebar.header("⚙️ システム設定 ＆ パラメータ")

# APIキー設定
api_key_input = st.sidebar.text_input(
    "OpenAI API Key (未入力時は.envから自動読込)",
    value=OPENAI_API_KEY,
    type="password"
)

# モデル選択
model_choice = st.sidebar.selectbox(
    "利用AIモデル",
    options=["gpt-4o-mini", "gpt-4o"],
    index=0,
    help="gpt-4o-mini は高速かつ低コストで月4,000本の量産に最適です。"
)

# キャラクター選択
char_keys = list(CHARACTERS.keys())
selected_char_id = st.sidebar.selectbox(
    "案内キャラクター（ご縁ガール）",
    options=char_keys,
    format_func=lambda k: f"{CHARACTERS[k]['name']} ({CHARACTERS[k]['tagline']})"
)
char_info = CHARACTERS[selected_char_id]

# キャラクター画像表示
if os.path.exists(char_info["image_path"]):
    st.sidebar.image(char_info["image_path"], caption=f"【{char_info['name']}】", width=180)

# 音声エンジン選択
tts_engine = st.sidebar.radio(
    "音声合成エンジン",
    options=["edge-tts (超高品質・ローカル無料)", "OpenAI TTS (tts-1)"],
    index=0
)
prefer_openai_tts = "OpenAI" in tts_engine

# セーフゾーンガイド線の表示切替
show_guide = st.sidebar.checkbox("SNSセーフゾーン境界線（ガイド）を表示する", value=False)

st.sidebar.divider()
st.sidebar.info("""
**💡 月4,000本量産化のポイント:**
- **Ken Burns実写モーション**: 静止画から滑らかにパン＆ズームして縦型動画化
- **セーフゾーン徹底**: Instagram/TikTokのUI被りをゼロにして視聴維持率を最大化
- **完全納品構造**: 40秒動画、SNS投稿文、表紙、台本を自動ZIP化
""")

# メインコンテンツ: 2カラム
col_left, col_right = st.columns([1, 1], gap="large")

with col_left:
    st.subheader("🏢 1. 店舗・企業情報の入力")

    shop_name = st.text_input("店舗・施設名", value="", placeholder="例: ○○カフェ / ○○ホテル / ○○レストラン")
    location = st.text_input("エリア・所在地", value="", placeholder="例: 栃木県那須塩原市... (駅徒歩○分)")
    category = st.selectbox(
        "業種・ジャンル",
        options=["カフェ・スイーツ", "ホテル・宿泊", "和食・レストラン", "観光地・パワースポット", "特産品・お土産", "体験アクティビティ"]
    )
    features = st.text_area(
        "主な特徴・アピールポイント（台本・SNS文に反映されます）",
        value="",
        placeholder="例: 看板メニュー、自慢のスイーツ、絶景、こだわりの手作り料理、限定グッズなど",
        height=100
    )
    official_account = st.text_input("店舗公式SNSアカウント（任意）", value="", placeholder="@account_name")

    # 背景写真の選択またはアップロード
    st.write("📷 **使用する背景写真 (4シーン分)**")
    upload_files = st.file_uploader(
        "店舗の写真をアップロード（最大4枚、未指定時はデフォルト実写を使用）",
        type=["jpg", "jpeg", "png"],
        accept_multiple_files=True
    )

    bg_sources = []
    if upload_files and len(upload_files) > 0:
        for idx, uf in enumerate(upload_files[:4]):
            save_path = SCRATCH_DIR / f"upload_{idx}.jpg"
            with open(save_path, "wb") as f:
                f.write(uf.getbuffer())
            bg_sources.append(str(save_path))
    else:
        bg_sources = DEFAULT_BACKGROUND_SAMPLES

    # サンプル写真プレビュー
    cols_thumb = st.columns(4)
    for i, bs in enumerate(bg_sources[:4]):
        with cols_thumb[i]:
            if os.path.exists(bs):
                st.image(bs, caption=f"シーン{i+1}", use_container_width=True)

    st.divider()

    # 操作ボタン群
    btn_col1, btn_col2 = st.columns(2)
    with btn_col1:
        if st.button("① AI台本＆SNS文の生成 🚀", use_container_width=True, type="secondary"):
            with st.spinner("OpenAI APIにて冒頭2秒フック台本とSNS投稿文を生成中..."):
                st.session_state.script_data = generate_video_script(
                    shop_name=shop_name,
                    location=location,
                    category=category,
                    features=features,
                    character_id=selected_char_id,
                    model=model_choice,
                    api_key=api_key_input
                )
                st.session_state.sns_data = generate_sns_metadata(
                    shop_name=shop_name,
                    location=location,
                    category=category,
                    features=features,
                    official_account=official_account,
                    character_id=selected_char_id,
                    model=model_choice,
                    api_key=api_key_input
                )
                st.success("AI台本およびSNS投稿文の生成が完了しました！")

    with btn_col2:
        if st.button("③ 9:16画像合成プレビュー 🖼️", use_container_width=True):
            if not st.session_state.script_data:
                st.warning("先に「① AI台本＆SNS文の生成」を実行してください。")
            else:
                with st.spinner("Pillowで9:16画像合成およびセーフゾーンテロップを配置中..."):
                    scenes = st.session_state.script_data.get("scenes", [])
                    hook_title = st.session_state.script_data.get("hook_title", "")
                    composed = []
                    for idx, sc in enumerate(scenes):
                        bg_src = bg_sources[idx]
                        c_img = compose_scene_image(
                            background_source=bg_src,
                            character_id=selected_char_id,
                            hook_title=hook_title if idx == 0 else "",
                            scene_tag=sc.get("tag", f"シーン{idx+1}"),
                            headline=sc.get("telop_headline", ""),
                            narration=sc.get("narration", ""),
                            show_safe_zone_guide=show_guide
                        )
                        composed.append(c_img)
                    st.session_state.composed_images = composed
                    st.success("4シーンの9:16画像合成プレビューが完了しました！")

    # 一括全自動実行ボタン
    if st.button("⚡ 【一括全自動】40秒動画レンダリング ＆ 完全納品パッケージ作成 🎬", use_container_width=True, type="primary"):
        with st.spinner("全国1,000店舗対応パイプラインを一括実行中（音声合成・10秒動画化・BGMミックス・納品ZIP生成）..."):
            pipeline = VideoProductionPipeline(
                character_id=selected_char_id,
                model=model_choice,
                api_key=api_key_input
            )
            progress_bar = st.progress(0.0)
            status_text = st.empty()

            def p_cb(step, total, msg):
                progress_bar.progress(step / total)
                status_text.text(f"[{step}/{total}] {msg}")

            result = pipeline.run(
                shop_name=shop_name,
                location=location,
                category=category,
                features=features,
                background_sources=bg_sources,
                prefer_openai_tts=prefer_openai_tts,
                show_safe_zone_guide=show_guide,
                progress_callback=p_cb
            )

            st.session_state.package_result = result
            st.session_state.script_data = result.get("script_data")
            st.session_state.sns_data = result.get("sns_data")
            st.success("🎉 40秒ショート動画および完全納品パッケージの作成が完了しました！")

with col_right:
    st.subheader("📱 2. 生成結果・プレビュー ＆ 納品パッケージ")

    # タブ切り替え
    tab_video, tab_script, tab_sns, tab_images, tab_delivery = st.tabs([
        "🎬 40秒完成動画", "📄 AI台本(冒頭フック)", "📝 SNS投稿文", "🖼️ 9:16画像合成", "📦 納品パッケージ"
    ])

    with tab_video:
        if st.session_state.package_result and "video_path" in st.session_state.package_result:
            video_file = st.session_state.package_result["video_path"]
            if os.path.exists(video_file):
                st.video(video_file)
                st.success("✅ 40秒ショート動画 (1080x1920 / 30fps / BGMミックス済み)")
                with open(video_file, "rb") as f:
                    st.download_button(
                        "📥 完成動画（01_完成動画.mp4）をダウンロード",
                        data=f,
                        file_name="01_完成動画.mp4",
                        mime="video/mp4",
                        use_container_width=True
                    )
        else:
            st.info("👈 左側の「【一括全自動】40秒動画レンダリング」ボタンをクリックすると、ここに完成した縦型ショート動画がプレビューされます。")

    with tab_script:
        if st.session_state.script_data:
            sd = st.session_state.script_data
            st.markdown(f"### ★ 冒頭2秒フック (スクロール停止):")
            st.markdown(f"<div style='background: #fef08a; color: #1e1b4b; padding: 12px; border-radius: 8px; font-size: 18px; font-weight: 800;'>{sd.get('hook_title')}</div>", unsafe_allow_html=True)
            st.caption(f"サブタイトル: {sd.get('hook_subtitle')}")

            st.write("---")
            for sc in sd.get("scenes", []):
                st.markdown(f"**【シーン {sc.get('scene_id')}】（{sc.get('time_range')}）: {sc.get('tag')}**")
                st.markdown(f"- **テロップ見出し:** `{sc.get('telop_headline')}`")
                narr = sc.get('narration', '')
                st.markdown(f"- **ナレーション ({len(narr)}文字 / 30〜40字以内):** 『{narr}』")
                st.caption(f"動画生成プロンプト: {sc.get('video_prompt')}")
        else:
            st.info("台本未生成です。「① AI台本＆SNS文の生成」をクリックしてください。")

    with tab_sns:
        if st.session_state.sns_data:
            formatted_sns = format_sns_post_text(st.session_state.sns_data)
            st.text_area("納品用 SNS投稿文（コピー用）", value=formatted_sns, height=360)
            st.caption("Instagram Reels / TikTok / YouTube Shorts にそのまま貼り付けて投稿できます。")
        else:
            st.info("SNS投稿文未生成です。")

    with tab_images:
        if st.session_state.composed_images:
            cols_grid = st.columns(2)
            for idx, cimg in enumerate(st.session_state.composed_images):
                with cols_grid[idx % 2]:
                    st.image(cimg, caption=f"シーン{idx+1} (9:16 セーフゾーン合成)", use_container_width=True)
        else:
            st.info("「③ 9:16画像合成プレビュー」を実行すると、ここに合成された縦型画像が表示されます。")

    with tab_delivery:
        if st.session_state.package_result:
            pr = st.session_state.package_result
            st.markdown("### 📁 クライアント納品フォルダ構成")
            st.code(f"""
{pr.get('package_dir')}
├── 01_完成動画.mp4  (40秒ショート動画 1080x1920)
├── 02_SNS投稿文.txt  (キャプション・ハッシュタグ・タグ)
├── 03_サムネイル画像.jpg  (表紙画像)
├── 04_台本テキスト.txt  (全シーン構成)
└── metadata.json  (API連携メタデータ)
            """, language="text")

            zip_p = pr.get("zip_path")
            if zip_p and os.path.exists(zip_p):
                with open(zip_p, "rb") as zf:
                    st.download_button(
                        "📦 完全納品パッケージ (ZIP) を一括ダウンロード",
                        data=zf,
                        file_name=os.path.basename(zip_p),
                        mime="application/zip",
                        use_container_width=True,
                        type="primary"
                    )
        else:
            st.info("一括パイプライン完了後に納品フォルダのダウンロードリンクが表示されます。")
