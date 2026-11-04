> 現行の運用はMiniMax 768p・通常1人・工程別承認・手動入力対応です。最新仕様と本番反映の境界は `MINIMAX_AUTOMATION.md`（controlからは1階層上）と `PROCESS_AUDIT.md` を参照してください。以下には以前の実装説明も含まれます。

# 本番共通の自動制作ワーカー（MiniMax H3 Max Turbo 768p + VOICEVOX）

2026-11-04: MiniMaxへの切り替えと自動対象選定を実装・無課金検証。自動課金は停止、本変更の本番反映は未実施。現在の仕様は[MINIMAX_AUTOMATION.md](MINIMAX_AUTOMATION.md)。以下には旧モデルの検証記録も含む。

2026-11-03。画像の合成も含めた制作処理を一つのワーカーに統合しました。5秒テストと40秒本編は同じコードを使用し、シーン数・秒数を制作JSONで指定します。既存の登録フォーム、管理画面、Firestore/Storageの保存処理は変更していません。

## この処理で自動実行する工程

1. 制作JSONの店舗情報・実写真・出演者・台詞を読み込む。
2. 台本が未指定なら、実写真4枚以上・確認済み特徴2項目以上から、事実に基づく4シーン×10秒の台本を構成。未確認の価格・設備・サービス等は創作しない。
3. 台本の画像番号で実写真を選択。指定の写真がない場合は停止し、他店舗・別キャラクターへ置き換えない。
4. Pillowで背景を9:16に整え、登録済み透過キャラクターPNGを左右の固定配置ルールで合成。背景や人物を生成AIで描き直さない。顔・衣装は同じ登録素材を再利用する。
5. VOICEVOX Engineで全シーンの全台詞を先に生成し、実音声の尺が各場面に収まるか確認する。収まらなければ有料映像を送る前に停止。
6. 公式スキーマと料金を確認し、予算範囲内でfal.aiへ無音のImage-to-Videoを1本ずつ送る。既定はSeedance 1.5 Pro。
7. 出力の実尺・9:16・720p以上を確認。FFmpegで映像側の音声を使わず、VOICEVOX WAVだけを音声入力にする。
8. 実音声の開始・終了時刻に合わせた話者付き字幕、見出し、冒頭2秒フック、標準BGMを合成。
9. キャプション、ハッシュタグ、出演者・VOICEVOXクレジット、サムネイル、review.html/review.mp4を出力。
10. 状態をawaiting_reviewにし、確認用メッセージの下書きを保存する。店舗側・紹介元の承認記録が揃った後だけdelivery.mp4を作成する。

厳密な音素連動リップシンクは行わず、VOICEVOXを後から重ねるナレーション方式です。話者のIDだけでなく、稼働中Engineの/speakersから実際の話者名・スタイルを照合してクレジットを記録します。他社TTSや生成モデル音声へのフォールバックはありません。

## 作成ファイル

- plan.mjs: 入力検証、出演者解決、台本、写真選択、無音プロンプト。
- composite.py: 背景＋1〜3体の登録透過素材を自動配置。背景上部の画素不変・人物の全身が切れない範囲を検証。
- voice.mjs: ローカルVOICEVOX起動確認、話者照合、audio_query→synthesis。
- voice_editor.mjs: 音声結合、台詞タイミング、字幕、冒頭2秒、BGM、映像音声の除外。
- pipeline.mjs: 画像合成から確認パッケージまでの一括処理、予算・ロック・再開、保存済み映像の再編集、承認記録。
- queue.mjs: 信頼されたローカル制作JSONを順次処理するキューワーカー。キュー全体の予算予約と失敗時の自動再課金防止。
- setup_voicevox.mjs: 公式Windows CPU版0.26.0をSHA256確認後に.toolsへ展開。初期構成は話者2/3を含むmodel/0.vvm。既存アプリは変更しない。
- assets/production_characters/: 今回のみるく灰色スーツ、モーちゃんの透過素材と由来・ハッシュのmanifest.json。
- test/production_voicevox_test.mjs / test/production_editor_smoke.mjs: 合成・音声・40秒計画・実編集の検証。

キャラクターの背景透過は初回の素材登録として準備済みです。制作ごとに画像生成ツールを操作する必要はなく、以降のホテル背景とキャラクターの合成はワーカーが処理します。既存の別ポーズ素材は変更していません。

## 必要な環境

Node.js 24、Python + Pillow、FFmpeg、日本語フォント、FAL_KEY（既存FAL_API_KEYも読込）、VOICEVOX Engine。Geminiのキーは使いません。Windowsでは既存Python/FFmpegを検出し、別環境ではPYTHON_PATH/FFMPEG_PATH/VIDEO_FONT_FILEを設定します。

VOICEVOX Engineは127.0.0.1:50021に限定して使用。VOICEVOX_API_URLまたはVOICEVOX_ENGINE_EXEで変更可。準備済みの.tools内Engineがあればワーカーが自動起動します。初回セットアップは次のコマンドです。

```powershell
node video_pipeline/production/setup_voicevox.mjs
```

公式アーカイブ約1.8GBの取得を含み、初回は約2.7GiBの空き容量が必要。共通エンジンと今回のmodel/0.vvmだけを展開し、成功後は取得したインストーラーを除去して空きを回復します。四国めたん・ずんだもん以外の話者を使う場合は、対応モデルを導入したEngineを指定してください。話者不在の場合は有料生成前に停止します。

## 入力例と実行

```json
{
  "name": "NASU MIDCITY HOTEL",
  "model": "minimax",
  "campaignId": "2026-11",
  "edition": "01",
  "photos": ["実際のホテル背景.png"],
  "characters": [{"id":"karino-milk"}, {"id":"moo-chan"}],
  "scenes": [{
    "title":"NASU MIDCITY HOTEL", "imageIndex":0, "duration":5,
    "dialogue":[
      {"characterId":"karino-milk", "text":"みるくです！"},
      {"characterId":"moo-chan", "text":"もーちゃんだよ、よろしくもん！"}
    ]
  }],
  "hook":"みるくとモーちゃんがご案内",
  "caption":"NASU MIDCITY HOTELを、狩野みるくとモーちゃんがご紹介します。",
  "hashtags":["#NASUMIDCITYHOTEL", "#ご縁ガール"]
}
```

campaignId/editionは月・制作番号を区別するときに指定。再実行で同じ成果物を取り出すときは値を変更しないでください。変更すると別の有料制作ジョブになります。40秒の場合は4枚の写真・2項目以上の特徴を入力してscenesを省略するか、4シーン×10秒の台本を指定します。フックを含む完成尺は42秒です。

```powershell
# 画像合成までの準備。有料APIを呼ばない
node video_pipeline/production/pipeline.mjs --input 制作.json
# 音声合成・映像生成・編集まで。5秒テストの例
node video_pipeline/production/pipeline.mjs --input 制作.json --execute --budget-usd 0.30
# 保存済み素材の編集だけ。ネットワーク/API呼び出しなし
node video_pipeline/production/pipeline.mjs --render-only --job deliverables/production/ジョブID
# 両者の承認を運営者が記録（本人認証付きWeb承認ではない）
node video_pipeline/production/pipeline.mjs --job deliverables/production/ジョブID --approve participant --reviewer 店舗確認者名
node video_pipeline/production/pipeline.mjs --job deliverables/production/ジョブID --approve referrer --reviewer 紹介元確認者名
# 信頼された制作JSONを監視して一括制作（全キューの予算、運営の明示指示で起動）
node video_pipeline/production/queue.mjs --queue scratch/production_queue --execute --budget-usd 5
```

画像ソース・台本・素材ハッシュ・制作番号でジョブを識別し、完成済みなら再生成しません。未完了でrequest_idが既知なら状態照会を再開し、不明なら自動再課金せず停止します。モデルはfal_compareの送信ガード付きSDKを共有します。再編集後は前の承認を持ち越しません。

## 実動作確認

2026-11-03、ユーザー指示のホテルと2キャラクターで同じワーカーを実行しました。

- 出力: deliverables/production/253f76e2e8f3b61cabd6dc51/
- 画像: composite-1.pngをワーカー自身が生成。背景の描き直しなし。
- 映像: Seedance 1.5 Pro、generate_audio=false / camera_fixed=true。生出力720×1280、5.042秒、音声トラック0。
- 音声: 実VOICEVOX Engine 0.26.0。みるく=四国めたんノーマル(ID2)、モーちゃん=ずんだもんノーマル(ID3)。台詞の合計3.032秒。
- 編集: 2秒フック＋5秒本編、字幕、BGM。完成7.035秒、720×1280、2.18MB、音声トラック1。
- 生成: 約67秒。映像の推定0.1296 USD、予約0.1944 USD、予算0.30 USD。実請求額は未取得。追加の自動有料再試行なし。
- フレーム目視、production_voicevox_test、production_editor_smokeに成功。後者は音付き生成映像と無音WAVを入力し、出力の最大音量が-80dB未満になることで生成音声の混入がないことを実編集で検証。
- 同じ入力の再実行は、ネットワークを無効にしても完成済みジョブを返すことを確認。
- 40秒の自動計画は検証済み。実際に40秒分を有料生成したわけではありません。

## 現時点の接続範囲

管理画面・認証付きAPI・クラウドジョブ起動・Firestore/非公開GCS保存・動画閲覧・承認受領記録の実装を追加しました。詳細はcontrol/README.mdとcloud/README.mdを参照。Google CloudとNetlify本番への配置、クラウドでの合成・保存・実VOICEVOX/編集検証を完了しました。有料映像生成は月間予算未指定のため停止中です。詳細はcloud/DEPLOYMENT.mdを参照。本人認証付きの外部承認URL、承認通知、外部送信は未接続です。

Google Cloud・Netlify本番への配置はユーザー承認後に実施。GitHub pushは行っていません。既存の登録・画像保存機能は変更していません。
