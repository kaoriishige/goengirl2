"""
② SNS最適化データ自動生成モジュール (OpenAI API / gpt-4o-mini / gpt-4o)
"""

import json
import logging
from typing import Dict, Any, Optional
from openai import OpenAI
from video_studio.config import OPENAI_API_KEY, CHARACTERS

logger = logging.getLogger(__name__)

SNS_SYSTEM_PROMPT = """あなたはSNS（Instagram Reels / TikTok / YouTube Shorts）のフォロワー・再生数を爆発的に伸ばすプロマーケターです。

店舗紹介ショート動画とセットで投稿するための、以下の最適化データをJSON形式で出力してください：

1. 【キャプション (caption)】:
   - 冒頭1行目に目を引くインパクトのあるフック一文（SNSアルゴリズムおよび視聴者の離脱防止に最適化）。
   - 店舗の魅力・所在地・おすすめポイントを箇条書きを交えて分かりやすく記載。
   - 来店・保存・いいねを促すコールトゥアクション（「保存して旅行の参考にしてね！」「気になる人はプロフィールのリンクへ！」等）。
   - 絵文字を適度に使用し親しみやすく。

2. 【ハッシュタグ (hashtags)】:
   - 自店舗または紹介先店舗のハッシュタグ（※他店・近隣紹介動画の場合は、ハッシュタグに必ず「#紹介先店舗名」を含めること）。
   - 地域名ハッシュタグ（例: #那須塩原 #那須観光 #栃木県）
   - ジャンル・業種ハッシュタグ（例: #那須ホテル #那須グルメ #カフェ巡り）
   - トレンド・発見系ハッシュタグ（例: #女子旅 #週末旅行 #ご縁ガール #ショート動画）
   - 10〜15個程度。

3. 【メンションタグ (mention_tags)】:
   - 紹介店舗・企業の公式アカウントタグ（例: @nasu_midcity_hotel、公式情報がなければ仮のアカウント形式）
   - @goengirl_official

4. 【YouTube Shorts用タイトル (youtube_title)】:
   - 30文字以内でクリック率の高いタイトル。
"""


def generate_sns_metadata(
    shop_name: str,
    location: str = "栃木県那須塩原市",
    category: str = "ホテル・宿泊",
    features: str = "駅西口徒歩3分、客室Wi-Fi完備、地元野菜の朝食バイキング",
    official_account: str = "",
    character_id: str = "karino-milk",
    target_spot_name: Optional[str] = None,
    model: str = "gpt-4o-mini",
    api_key: Optional[str] = None
) -> Dict[str, Any]:
    """
    OpenAI APIによりInstagram/TikTok/YouTube Shorts向けの最適化データを生成する。
    他店・近隣紹介動画（target_spot_name指定時）の場合はハッシュタグに紹介先店舗名を必ず含める。
    """
    char_info = CHARACTERS.get(character_id, CHARACTERS["karino-milk"])
    key = api_key or OPENAI_API_KEY

    intro_instruction = ""
    if target_spot_name:
        intro_instruction = f"- 紹介先店舗・スポット名: {target_spot_name}（※紹介動画のため、ハッシュタグに必ず「#{target_spot_name.replace(' ', '')}」を含めてください）\n"

    user_prompt = f"""以下の店舗情報と紹介キャラクターをもとに、SNS AIと人に選ばれる最適化メタデータを生成してください。

- 店舗名: {shop_name}
- エリア: {location}
- 業種: {category}
- 特徴: {features}
{intro_instruction}- 店舗公式アカウント: {official_account or '@' + shop_name.replace(' ', '_').lower()}
- レポーターキャラクター: {char_info['name']}
"""

    if key:
        try:
            client = OpenAI(api_key=key)
            response = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": SNS_SYSTEM_PROMPT},
                    {"role": "user", "content": user_prompt}
                ],
                response_format={"type": "json_object"},
                temperature=0.7,
            )
            content = response.choices[0].message.content
            parsed = json.loads(content)
            # 紹介店舗タグが漏れていた場合の確実な補完
            if target_spot_name:
                t_tag = f"#{target_spot_name.replace(' ', '')}"
                if t_tag not in parsed.get("hashtags", []):
                    parsed.setdefault("hashtags", []).insert(0, t_tag)
            return parsed
        except Exception as e:
            logger.warning(f"OpenAI API呼び出しエラー。フォールバックSNSデータを生成します: {e}")

    # フォールバック
    account_tag = official_account or f"@{shop_name.replace(' ', '_').lower()}"
    fallback_hashtags = [
        f"#{shop_name.replace(' ', '')}",
        "#那須塩原",
        "#那須観光",
        "#栃木旅行",
        "#ご縁ガール",
        "#おすすめスポット",
        "#週末旅行",
        "#国内旅行",
        "#ショート動画",
        "#Reels"
    ]
    if target_spot_name:
        t_tag = f"#{target_spot_name.replace(' ', '')}"
        if t_tag not in fallback_hashtags:
            fallback_hashtags.insert(0, t_tag)

    return {
        "youtube_title": f"【衝撃】{location}の隠れ名所！{shop_name}が最高すぎた…！",
        "caption": (
            f"✨【{location}】行かなきゃ損！『{shop_name}』をご紹介🌸\n\n"
            f"ご縁ガール公式アンバサダーの{char_info['name']}です！\n"
            f"今回は{location}にある大人気スポット【{shop_name}】に潜入してきました✨\n\n"
            f"📌 おすすめポイント：\n"
            f"・{features}\n"
            f"・観光・旅行・ビジネスの拠点に最適！\n"
            f"・ロビーではご縁ガール等身大パネルがお出迎え✨\n\n"
            f"ぜひ行ってみてね！保存しておくと旅行の計画時に便利です🔖\n\n"
            f"詳細・ご予約は公式アカウントまたはプロフィールリンクからどうぞ！\n"
            f"📍 {location} / {shop_name}"
        ),
        "hashtags": fallback_hashtags,
        "mention_tags": [
            account_tag,
            "@goengirl_official"
        ]
    }


def format_sns_post_text(sns_data: Dict[str, Any]) -> str:
    """納品用テキスト（02_SNS投稿文.txt）に整形する"""
    caption = sns_data.get("caption", "").strip()
    hashtags = " ".join(sns_data.get("hashtags", []))
    mentions = " ".join(sns_data.get("mention_tags", []))
    yt_title = sns_data.get("youtube_title", "")

    return f"""━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【YouTube Shorts タイトル】
{yt_title}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【Instagram Reels / TikTok / YouTube Shorts 投稿本文】
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{caption}

{mentions}

{hashtags}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
【ご縁ガール 動画制作・公式認定】
※この動画は地域事業者様向け「ご縁ガール AIショート動画自動制作スタジオ」にて生成されました。
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
"""
