# Omni 1.1 Flash + VOICEVOX 制作ワーカー

2026-11-03。添付「動画制作プロセス (1).pdf」の14工程を基にした独立したサーバー/PC用ワーカー。既存の登録・承認・画像保存フローは変更しない。

接続するのは **Google Gemini API**。Flowのブラウザー自動操作やOmniHumanではない。

- 映像: `POST https://generativelanguage.googleapis.com/v1beta/interactions` / `gemini-omni-1.1-flash`
- 台本・SNS文章: Gemini `generateContent` / `GEMINI_SCRIPT_MODEL`（既定 `gemini-3.5-flash-lite`）
- 音声: 自分のVOICEVOX Engine、`POST /audio_query` → `POST /synthesis`。他社TTSへの切替なし。
- 編集: FFmpeg。Omniの音声は全除去し、VOICEVOXと権利確認済みBGMだけを入れる。

## 資料との対応

1. 店舗JSONの公開情報だけを読み込む。連絡先・管理トークン・非公開情報は台本APIに送らない。
2. 4〜5シーンの台本を生成（持ち込み台本JSONも指定可）。
3. 各シーンの画像番号を台本から選択。
4. 店舗画像と公式キャラクターをFFmpegで合成。同じ公式画像を全シーンに使用。
5. 合成画像と公式キャラクター画像をOmniの参照画像として送り、各10秒を要求。実尺9.5秒未満は停止し、短い動画を成功扱いしない。
6–7. 映像を縦720×1280/24fpsに統一し、VOICEVOX・見出し・字幕を合成して連結。
8. 冒頭に2秒のフック画面。42秒（4シーン）または52秒（5シーン）。
9–10. BGMとVOICEVOXナレーションを合成。音声が9.8秒を超えるシーンは台本修正を要求。
11–12. caption.txtとsocial.jsonにキャプション・ハッシュタグ・出演・VOICEVOXクレジットを書き出す。
13. review.html / review.mp4 / thumbnail.pngでサンプル確認。外部へのメール送信や管理画面へのサンプル登録は未接続。
14. 店舗側participantと紹介元referrerの両方の確認をCLIに記録した後だけdelivery.mp4を作る。これは運営者のローカル承認記録で、本人認証付きのWeb承認ではない。修正は新しい台本・入力のジョブで行い、以前の承認を持ち越さない。

## 必要な設定

- Gemini APIの課金設定と、このモデルを利用できるAPIキー。`GEMINI_API_KEY`をPC/サーバーの環境変数またはルートの無視済み.envに設定。キーをブラウザーやGitへ保存しない。
- VOICEVOX Engineを同じPC/コンテナの127.0.0.1:50021で起動。`VOICEVOX_API_URL`で変更可能。外部公開Engineはこの実装の対象外。
- FFmpeg（自動検出または`FFMPEG_PATH`）。日本語フォント（Windows既定msgothic.ttc、他環境は`VIDEO_FONT_FILE`）。
- 使用権を確認したBGMファイルを入力JSONのbgmPathか`BGM_FILE`で指定。
- 公式キャラクターIDと登録済みの画像・VOICEVOX話者。registry/characters.jsonを利用する。

## 実行

店舗JSONの例（ローカルファイルの相対パスは実行ディレクトリ基準）:

```json
{
  "name": "店舗名",
  "address": "所在地",
  "category": "飲食店",
  "features": ["実際に確認した特徴"],
  "characterId": "karino-milk",
  "images": ["写真1.png", "写真2.png", "写真3.png", "写真4.png"],
  "bgmPath": "使用許諾済みBGM.wav"
}
```

管理画面の店舗レコードJSON（assets配列）も入力可。`characterId`と`bgmPath`を運営が指定する。画像URLはgoengirl.comまたは本プロジェクトのFirebase店舗画像に限定。JPEG/PNG等FFmpegがデコードできる画像を使う。

```powershell
# APIを実行せず制作リクエストを準備
node video_pipeline/omni_flash/run.mjs --input 店舗.json
# 有料APIを実行して確認用パッケージ作成
node video_pipeline/omni_flash/run.mjs --input 店舗.json --generate
# 明示した台本で作る場合
node video_pipeline/omni_flash/run.mjs --input 店舗.json --plan 台本.json --generate
# 動画確認後、運営担当者が両者の承認を記録
node video_pipeline/omni_flash/run.mjs --job deliverables/omni_flash/ジョブID --approve participant --reviewer 店舗確認者名
node video_pipeline/omni_flash/run.mjs --job deliverables/omni_flash/ジョブID --approve referrer --reviewer 紹介元確認者名
```

出力はGitから除外済みのdeliverables/omni_flash/ジョブID。完了したシーンは再利用。Googleから動画URIを受け取った後のダウンロード失敗は再生成せず再取得する。生成POSTの結果が不明な場合は自動再課金しない。state.jsonにuncertainを残して停止するので、運営がプロバイダー側の結果を照合する。`--generate`の同一ジョブを並列実行しない。

## 検証と未接続部分

- test/omni_flash_pipeline_test.mjs: モックAPIで公式REST形式、URI準備待ち、キーのヘッダー送信、個人情報の除外、VOICEVOXのみ使用、二者承認を検証。
- test/omni_flash_render_smoke.mjs: 実FFmpegで画像合成、元動画音声の除去、日本語字幕、2秒フック、音声+BGM、縦動画とサムネイル生成。
- 有料Omni APIと実VOICEVOXによる完成作品の生成は未実行。APIキーのモデル利用権・音声話者は実接続時に確認する。
- キャラクターの参照画像を固定しても、生成AIの顔・衣装一致を100%保証できない。確認用動画で確認し、不一致なら本納品せず修正する。
- 登録イベント→キュー→ワーカー起動、Firestore/Storageへの成果物同期、認証付きWeb承認、宛先確認と外部送信、実行環境の常時稼働は未接続。現段階はJSONを受けて一括制作するCLIワーカーであり、サイト全体の無人運転が完成したという意味ではない。
- 本番デプロイ・GitHub pushは実行していない。

公式仕様: https://ai.google.dev/gemini-api/docs/omni / https://voicevox.github.io/voicevox_engine/api/
