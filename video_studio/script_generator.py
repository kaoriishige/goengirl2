"""
① AI台本生成 ＆ 冒頭フック最適化モジュール (OpenAI API / gpt-4o-mini / gpt-4o)
"""

import json
import logging
from typing import Dict, Any, Optional
from openai import OpenAI
from video_studio.config import OPENAI_API_KEY, CHARACTERS

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """あなたは「ご縁ガール」の地域紹介SNSショート動画（Instagram Reels / TikTok / YouTube Shorts）専属のプロ放送作家・SNS動画ディレクターです。

【動画の全体仕様】
- 全長40秒（10秒×4シーン）の縦型（9:16）動画。
- 登場キャラクター（ご縁ガール）が店舗・施設を紹介する構成。

【最重要ルール】
1. 【冒頭2秒フック (hook_title)】:
   動画の最初の2秒間で視聴者のスクロールを完全に停止させる、強烈なフックテキスト（キャッチコピー）。
   疑問形・意外性・損得勘定・知的好奇心を刺激する15文字前後のインパクトあるフレーズにしてください。
   （例：「まだ知らないの？」「那須でここ行かないと損！」「衝撃のコスパ最強ホテル」等）

2. 【4シーン構成（各10秒・計40秒）】:
   - Scene 1 (0〜10秒): 冒頭フック＋店舗の強烈な第一印象（何のお店か・立地）
   - Scene 2 (10〜20秒): こだわりの空間・絶品料理・独自サービスの深掘り
   - Scene 3 (20〜30秒): 利用者のリアルな感動・おすすめの過ごし方
   - Scene 4 (30〜40秒): 店舗の場所・予約情報・店舗への来店を促すコールトゥアクション（CTA）

3. 【文字数厳守】:
   - 各シーンのナレーション文字数は **必ず30文字〜40文字以内** （早口にならず10秒で自然に発話できる文字数）。
   - キャラクターの一人称・語尾の口調を忠実に反映してください。

4. 【動画生成プロンプト (video_prompt)】:
   - Gemini Omni / Kling AI / Veo などの画像・動画生成AIに直接渡すことのできる、カメラワーク（スローパン、ドリーイン等）や被写体のディテールを含むプロンプト（日本語または英語）。

必ず指定のJSONスキーマのみを出力してください（Markdownのコードブロックは不要、純粋なJSON）。
"""

JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "hook_title": {
            "type": "string",
            "description": "動画冒頭2秒でスクロールを止める強烈なフックキャッチコピー（15文字前後）"
        },
        "hook_subtitle": {
            "type": "string",
            "description": "フックを補足する1行サブタイトル（20文字前後）"
        },
        "target_audience": {
            "type": "string",
            "description": "想定視聴者ターゲット層"
        },
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "scene_id": {"type": "integer"},
                    "time_range": {"type": "string"},
                    "tag": {"type": "string", "description": "シーン見出しタグ（例: 🏨 立地抜群）"},
                    "telop_headline": {"type": "string", "description": "上部テロップ用大見出し（12文字以内）"},
                    "narration": {"type": "string", "description": "キャラクターが話すナレーション（30〜40文字厳守）"},
                    "video_prompt": {"type": "string", "description": "動画生成AI向けのカメラワーク指示付きプロンプト"}
                },
                "required": ["scene_id", "time_range", "tag", "telop_headline", "narration", "video_prompt"]
            },
            "minItems": 4,
            "maxItems": 4
        }
    },
    "required": ["hook_title", "hook_subtitle", "scenes"]
}


def generate_video_script(
    shop_name: str,
    location: str = "栃木県那須塩原市",
    category: str = "ホテル・宿泊",
    features: str = "駅西口徒歩3分、広々快適客室、地元新鮮野菜の朝食バイキング、普通車駐車場無料",
    character_id: str = "karino-milk",
    model: str = "gpt-4o-mini",
    api_key: Optional[str] = None,
    description: str = "",
    appeal_points: str = "",
    url_or_image_path: str = ""
) -> Dict[str, Any]:
    """
    OpenAI API (gpt-4o-mini / gpt-4o) を呼び出し、40秒（10秒×4シーン）の最適化台本を生成する。
    """
    if description and not features:
        features = f"{description} {appeal_points}".strip()
    char_info = CHARACTERS.get(character_id, CHARACTERS["karino-milk"])
    key = api_key or OPENAI_API_KEY

    user_prompt = f"""以下の店舗情報とキャラクター設定に基づき、40秒（10秒×4シーン）のSNSショート動画台本をJSON形式で作成してください。

■ 店舗情報
- 店舗名: {shop_name}
- 所在地・エリア: {location}
- 業種・ジャンル: {category}
- 主な特徴・アピールポイント: {features}

■ 紹介キャラクター設定
- 名前: {char_info['name']}
- 一人称: {char_info['first_person']}
- キャラクター設定: {char_info['tagline']}

■ 厳守条件
1. 冒頭フック(hook_title)はスクロールを止める強烈な15文字前後のインパクト文字。
2. シーンは必ず4つ（各10秒）。
3. 各シーンのナレーションは **30〜40文字以内** を厳格に遵守。
"""

    if key:
        try:
            client = OpenAI(api_key=key)
            response = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt}
                ],
                response_format={"type": "json_object"},
                temperature=0.7,
            )
            content = response.choices[0].message.content
            data = json.loads(content)
            # シーンの正規化処理
            if "scenes" in data and isinstance(data["scenes"], list):
                norm_scenes = []
                for idx, s in enumerate(data["scenes"][:4]):
                    sid = s.get("scene_id") or s.get("id") or s.get("scene_number") or (idx + 1)
                    trange = s.get("time_range") or f"00:{(idx)*10:02d} - 00:{(idx+1)*10:02d}"
                    tag = s.get("tag") or f"シーン{idx+1}"
                    headline = s.get("telop_headline") or s.get("headline") or s.get("title") or f"シーン{idx+1}"
                    narration = s.get("narration") or s.get("script") or s.get("text") or ""
                    prompt = s.get("video_prompt") or s.get("prompt") or ""
                    norm_scenes.append({
                        "scene_id": int(sid),
                        "scene_number": int(sid),
                        "time_range": trange,
                        "tag": tag,
                        "telop_headline": headline,
                        "telop_text": headline,
                        "narration": narration,
                        "video_prompt": prompt
                    })
                data["scenes"] = norm_scenes
                if "hook_title" in data and "hook_text" not in data:
                    data["hook_text"] = data["hook_title"]
                if len(data["scenes"]) == 4:
                    return data
        except Exception as e:
            logger.warning(f"OpenAI API呼び出しエラー。フォールバック台本を生成します: {e}")

    # フォールバック（APIキー未設定時またはエラー時も手動テストが100%動くモック台本）
    return _generate_fallback_script(shop_name, location, category, features, char_info)


def _generate_fallback_script(
    shop_name: str,
    location: str,
    category: str,
    features: str,
    char_info: Dict[str, Any]
) -> Dict[str, Any]:
    """オフラインまたはAPIキー未設定時の高品質テンプレート台本"""
    char_name = char_info["name"]
    first_person = char_info["first_person"]
    hook_str = f"まだ知らないの？{shop_name}の魅力！"

    return {
        "hook_title": hook_str,
        "hook_text": hook_str,
        "hook_subtitle": f"{location}で大注目のスポットを{char_name}が全力紹介！",
        "target_audience": "観光客・ファミリー・出張ビジネスマン",
        "sns_caption": f"【{shop_name}】{location}のイチオシスポット！{features}",
        "hashtags": [f"#{shop_name}", f"#{location}", "#おすすめスポット", "#ご縁ガール", "#ショート動画"],
        "shop_tag": f"@{shop_name}",
        "scenes": [
            {
                "scene_id": 1,
                "scene_number": 1,
                "time_range": "00:00 - 00:10",
                "tag": "✨ 注目スポット",
                "telop_headline": f"{shop_name}へようこそ！",
                "telop_text": f"{shop_name}へようこそ！",
                "narration": f"こんにちは！{first_person}が{shop_name}をご案内！駅から近くてアクセス抜群だよ！",
                "video_prompt": f"Slow cinematic zoom into the entrance of {shop_name}, bright sunny morning, welcoming vibe, 4k ultra realistic vertical 9:16."
            },
            {
                "scene_id": 2,
                "scene_number": 2,
                "time_range": "00:10 - 00:20",
                "tag": "🏨 こだわり空間",
                "telop_headline": "広々清潔で超快適！",
                "telop_text": "広々清潔で超快適！",
                "narration": f"見て見て！広々した空間で心地よい時間！旅の疲れも一気に吹き飛んじゃうね！",
                "video_prompt": f"Smooth horizontal pan across a beautifully decorated interior room, warm ambient lighting, cozy atmosphere, 9:16 vertical."
            },
            {
                "scene_id": 3,
                "scene_number": 3,
                "time_range": "00:20 - 00:30",
                "tag": "🍴 絶品グルメ",
                "telop_headline": "地元食材を贅沢に満喫！",
                "telop_text": "地元食材を贅沢に満喫！",
                "narration": f"新鮮な地元食材を使ったメニューが大人気！一口食べれば笑顔になれるよ！",
                "video_prompt": f"Close-up food beauty shot of freshly prepared local delicacies, steam rising, delicious presentation, shallow depth of field, 9:16."
            },
            {
                "scene_id": 4,
                "scene_number": 4,
                "time_range": "00:30 - 00:40",
                "tag": "🚗 ご案内",
                "telop_headline": "今すぐチェックしてみてね！",
                "telop_text": "今すぐチェックしてみてね！",
                "narration": f"駐車場完備で観光の拠点にぴったり！詳しくは公式ページからチェックしてね！",
                "video_prompt": f"Wide shot of the building exterior with parking area, blue sky, golden sunset glow, high resolution, 9:16 vertical."
            }
        ]
    }
