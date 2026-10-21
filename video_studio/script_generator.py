"""
① AI台本 ＆ SNSテキスト生成モジュール (script_generator.py)
OpenAI API (gpt-4o-mini) を用いたショート動画台本・フック・SNS投稿文の自動生成
"""

import json
import logging
from typing import Dict, Any, Optional
from openai import OpenAI
from video_studio.config import OPENAI_API_KEY, DEFAULT_CHARACTER

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """あなたはSNSショート動画（Instagram Reels / TikTok / YouTube Shorts）専門の超一流ショート動画放送作家です。
キャラクター「かりの みるく」が企業・店舗を魅力的に紹介する40秒（10秒×4シーン）の縦型動画台本とSNS投稿用テキストを生成してください。

【キャラクター設定】
名前: かりの みるく（那須塩原の元気なご縁ガール）
口調: 明るく元気で親しみやすい口調。「〜だよ！」「〜してみてね！」など語尾を軽快に。

【最重要ルール】
1. hook_text（冒頭フック）:
   冒頭2秒で視聴者の指を完全に止めさせる、強烈なキャッチコピー（15文字以内厳守）。
   例：「まだ知らないの？」「那須でここ行かなきゃ損！」「衝撃の隠れ家スポット」等。

2. 4シーン構成（各10秒・計40秒）:
   - Scene 1: 冒頭フック＋店舗の強烈な第一印象（何のお店か・立地）
   - Scene 2: こだわりの絶品メニューや空間・独自サービスの深掘り
   - Scene 3: 利用者のリアルな感動・おすすめの過ごし方
   - Scene 4: 店舗の場所・予約情報・来店を促すコールトゥアクション（CTA）

3. ナレーション文字数の厳守:
   - 各シーンのナレーションは「必ず30文字〜40文字以内」にしてください（10秒で自然に話せる文字数）。

4. SNS投稿文（sns_caption）:
   - 絵文字を交えた、スクロールしたくなるInstagram/TikTok用紹介文（150〜250文字程度）。

5. ハッシュタグ（hashtags）:
   - トレンド・地域・業界別の最適化ハッシュタグ配列（例: ["#那須グルメ", "#栃木カフェ", "#ご縁ガール", ...]）。

6. 店舗公式タグ（shop_tag）:
   - 店舗公式アカウント等のタグ指定用プレースホルダー（例: "@shop_account"）。

必ず以下のJSONスキーマ形式のみで出力してください（Markdownのコードブロックは不要、純粋なJSON）。
"""

def generate_video_script(
    shop_name: str,
    description: str = "",
    appeal_points: str = "",
    url_or_image_path: str = "",
    api_key: Optional[str] = None
) -> Dict[str, Any]:
    """
    OpenAI API (gpt-4o-mini) を使用して台本およびSNSテキストを生成する。
    """
    key = api_key or OPENAI_API_KEY

    user_prompt = f"""
【店舗情報】
■ 店舗・施設名: {shop_name}
■ 概要・業種: {description or '観光・グルメ・おもてなし施設'}
■ アピールポイント: {appeal_points or 'こだわりの絶品体験と心地よい癒やしの空間'}
■ 参考URL / 画像情報: {url_or_image_path or '店頭・内観・料理写真'}

上記店舗の魅力を最大限に引き出すSNSショート動画台本を作成してください。
"""

    if key:
        try:
            client = OpenAI(api_key=key)
            response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt}
                ],
                temperature=0.7,
                response_format={"type": "json_object"}
            )
            raw_content = response.choices[0].message.content
            parsed = json.loads(raw_content)

            # バリデーション & フォーマット整形
            return normalize_script_output(parsed, shop_name)
        except Exception as e:
            logger.warning(f"OpenAI API呼び出し失敗。フォールバック台本を生成します: {e}")

    # APIキーなし、または例外発生時のフォールバック台本
    return generate_fallback_script(shop_name, description, appeal_points)


def normalize_script_output(data: Dict[str, Any], shop_name: str) -> Dict[str, Any]:
    """出力JSONのスキーマを正規化"""
    hook_text = data.get("hook_text") or data.get("hook_title") or f"{shop_name}知ってる？"
    if len(hook_text) > 15:
        hook_text = hook_text[:15]

    scenes = data.get("scenes") or []
    normalized_scenes = []
    default_keywords = ["店舗外観・看板", "こだわりメニュー・サービス", "快適な店内空間", "アクセス・スタッフ"]

    for i in range(4):
        if i < len(scenes):
            sc = scenes[i]
            narration = sc.get("narration") or sc.get("text") or f"{shop_name}の魅力をお届けするよ！"
            keyword = sc.get("background_keyword") or sc.get("keyword") or default_keywords[i]
            telop = sc.get("telop_text") or sc.get("telop") or narration[:14]
        else:
            narration = f"{shop_name}で最高のご縁を楽しんでね！"
            keyword = default_keywords[i]
            telop = f"ようこそ{shop_name}へ！"

        normalized_scenes.append({
            "scene_number": i + 1,
            "duration": 10.0,
            "narration": narration,
            "background_keyword": keyword,
            "telop_text": telop
        })

    sns_caption = data.get("sns_caption") or f"那須の素敵なお店【{shop_name}】をご紹介✨\nこだわりの空間とグルメをぜひ体験してみてね！\n#ご縁ガール"
    hashtags = data.get("hashtags") or ["#那須", "#栃木観光", f"#{shop_name}", "#ご縁ガール", "#ショート動画"]
    shop_tag = data.get("shop_tag") or f"@{shop_name.replace(' ', '_')}"

    return {
        "shop_name": shop_name,
        "hook_text": hook_text,
        "scenes": normalized_scenes,
        "sns_caption": sns_caption,
        "hashtags": hashtags,
        "shop_tag": shop_tag
    }


def generate_fallback_script(shop_name: str, description: str, appeal_points: str) -> Dict[str, Any]:
    """オフライン時・APIキー未設定時の高品質テンプレート台本"""
    clean_desc = description or "地元で大人気のおすすめスポット"
    clean_appeal = appeal_points or "こだわりの逸品と心安らぐ癒やしの空間"

    return {
        "shop_name": shop_name,
        "hook_text": f"{shop_name}知ってる？",
        "scenes": [
            {
                "scene_number": 1,
                "duration": 10.0,
                "narration": f"那須で話題の{shop_name}にやってきたよ！ここは絶対外せない注目スポットなの！",
                "background_keyword": "店舗外観とウェルカム看板",
                "telop_text": f"話題の{shop_name}！"
            },
            {
                "scene_number": 2,
                "duration": 10.0,
                "narration": f"見てこのこだわり！{clean_appeal[:20]}がもうたまらない美味しさなんだよ！",
                "background_keyword": "看板メニュー・サービス詳細",
                "telop_text": "絶品のこだわり体験！"
            },
            {
                "scene_number": 3,
                "duration": 10.0,
                "narration": f"心地よい空間でリラックスできて、訪れたみんなが大満足間違いなしの場所だよ！",
                "background_keyword": "店内のくつろぎ空間",
                "telop_text": "極上の癒やし空間！"
            },
            {
                "scene_number": 4,
                "duration": 10.0,
                "narration": f"みんなもぜひ{shop_name}に足を運んでみてね！素敵なご縁が待ってるよ！",
                "background_keyword": "店舗案内・笑顔のスタッフ",
                "telop_text": "今すぐチェック！"
            }
        ],
        "sns_caption": f"那須塩原の注目スポット【{shop_name}】をご紹介✨\n\n{clean_desc}\n{clean_appeal}\n\nぜひ遊びに行ってみてね！🌸",
        "hashtags": ["#那須", "#那須観光", "#栃木グルメ", f"#{shop_name}", "#ご縁ガール", "#かりのみるく"],
        "shop_tag": f"@{shop_name.replace(' ', '_')}"
    }
