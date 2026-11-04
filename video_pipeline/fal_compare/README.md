# fal.ai 動画生成AI比較テスト

2026-11-03。工程5のモデル比較だけを行う、Node.js 24対応の独立ツールです。既存の登録・画像保存・制作パイプラインは変更しません。Remotion、FFmpeg、Creatomate、Google Flowは使用しません。

## 作成ファイル

- cli.mjs: Windows対応CLI、停止・再開、閲覧専用HTTPサーバー。
- models.mjs: 3モデルの独立アダプター、共通プロンプト、公式入力検証、公式料金読み取り、費用計算。
- media.mjs: PNG/JPEG/WEBPの寸法確認、MP4の実尺・解像度・音声トラック解析、動画ダウンロード。
- runner.mjs: アップロード、逐次キュー実行、予算予約、重複・クラッシュ保護、停止・結果保存。
- report.mjs: HTML/JSON/Markdownレポート、手動評価、重み、月額費用表。
- schemas/{seedance,wan,kling}.json: 確認した公式OpenAPIの入力スキーマ。
- pricing.snapshot.json: 公式料金の取得元・取得日・計算式を記録した推定料金。
- test/fal_comparison_test.mjs / test/fal_comparison_browser_smoke.mjs: APIを実行しない自動テスト、実ブラウザー検証。

すべて新規ファイルです。依存パッケージは既存の@fal-ai/client 1.10.1を使用し、更新していません。

## キーと入力画像

FAL_KEYを環境変数またはルートの.envから読み込みます。既存設定との互換性のため、FAL_KEYがない場合はFAL_API_KEYも読み込みます。現在の.envには後者の設定を確認しました。値は出力していません。キーの実認証・残高確認は未実施です。

Netlifyに設定済みのキーはそのままで構いません。このツールはローカルNodeプロセスから動かすため、ローカル.envを使用します。Netlifyの設定変更・デプロイは実行していません。

指定するのは背景＋指定キャラクターを合成済みの1枚です。画像加工や別の画像・キャラクターの生成はしません。PNG/JPG/WEBP、10MB以内、300〜7680px、9:16。動画比較の実入力はまだ未指定です。動作確認では単色の9:16テスト画像を使い、外部アップロードもしていません。

## 操作方法

プロジェクト直下C:\Users\user\Desktop\ご縁ガールで実行します。Windowsの画像パスに空白がある場合は引用符で囲んでください。

```powershell
# 既定はドライラン。アップロード・生成APIは一切呼ばない
node video_pipeline/fal_compare/cli.mjs --image "C:\画像フォルダ\合成済み.png" --model all --budget-usd 1

# 比較HTMLをブラウザーで閲覧（生成操作のない読み取り専用サーバー）
node video_pipeline/fal_compare/cli.mjs --serve
# http://localhost:9324

# 公式料金だけ再確認（生成・アップロードはしない）
node video_pipeline/fal_compare/cli.mjs --refresh-prices
```

有料実行は運営の明示指示後にのみ使います。以下は実行手順であり、今回の作業では実行していません。

```powershell
# Seedanceだけ5秒。予算はUSDで指定
node video_pipeline/fal_compare/cli.mjs --image "C:\画像フォルダ\合成済み.png" --model seedance --budget-usd 0.30 --execute
# Wanだけ / Klingだけ: --model wan または --model kling

# 同じ画像で3モデルを順番に実行。並列生成しない
node video_pipeline/fal_compare/cli.mjs --image "C:\画像フォルダ\合成済み.png" --model all --budget-usd 1 --execute

# 通信が途切れた場合、既知request_idの状態照会・結果取得だけ再開
node video_pipeline/fal_compare/cli.mjs --resume テストID --budget-usd 1 --execute

# 別の端末ウィンドウから停止。実行中の端末ではCtrl+Cでも停止要求可能
node video_pipeline/fal_compare/cli.mjs --stop テストID
```

停止後の再開は、そのテストフォルダのSTOPファイルを運営が確認・除去してから行います。すでに処理中のリクエストはfal側で停止できず課金される場合があり、停止成功・返金と断定しません。generation.lockが残る場合は記載されたPIDの停止を確認し、運営がロックを解除します。

同じ画像・モデル・設定・プロンプトの完了済み結果は、新しい比較フォルダへコピーして再利用します。失敗・結果不明の生成を自動再送しません。意図的に再生成するときだけ、新規テストのコマンドに--new-attemptと--executeを両方付けます。料金は追加発生します。

## 課金保護

- --executeがない場合はネットワークのアップロード・生成呼び出しがゼロ。
- --executeには--budget-usdを必須とし、直前に公式料金と入力スキーマを再取得。取得・解析できない場合は停止。
- 予算予約は推定料金×1.5。全モデル合計が予算を超える場合、アップロードより前に拒否。失敗・停止・結果不明の場合も予約を勝手に返還しない。
- これはこのテストのローカル予算管理であり、falアカウント全体の強制上限ではない。実請求額は未取得として表示。推定額と請求額を混同しない。
- SDK 1.10.1はqueue.submitに独自リトライを持つため、config.retryだけに依存せず、実際の送信層でも1回のPOSTに制限。503を再現するSDKテストで、ネットワークPOSTが1回だけになることを検証。
- 排他ロック、画像SHA256、条件フィンガープリント、request_idと台帳によって重複送信を防止。送信直後のクラッシュは結果不明のまま停止し、自動再課金しない。
- .envとoutputsはGit除外済み。ローカルサーバーは127.0.0.1のみで、閲覧対象を比較ファイルに限定。.env、内部state.json、台帳ファイルは配信しない。

## 2026-11-03確認の推定料金

|モデル|無音5秒の推定USD|予算予約USD|40秒×月4,000本、再生成0%（4場面）|
|---|---:|---:|---:|
|Seedance 1.5 Pro|0.1296|0.1944|4,147.20|
|Wan 2.6 Flash|0.1250|0.1875|4,000.00|
|Kling 2.5 Turbo Standard|0.2100|0.3150|6,720.00|

3モデル合計推定0.4646 USD、予約合計0.6969 USD。予算1 USDで最初の3本をテストするコマンドを案内していますが、実行直前の再取得で変われば再計算します。

Seedanceは無音1.20 USD/100万動画token、(720×1280×24fps×秒数)/1024から推定。Wanは公式720p音声あり0.05 USD/秒の半額（公式Inputのgenerate_audio説明）。Klingは公式5秒0.21 USDから計算。

再生成率0/10/20/30%、4場面/5場面、各モデルの24ケースをJSONとHTMLに収録。率は「元の生成量に対する追加生成量」で、失敗率から1/(1-r)を計算した値とは区別します。Wan/Klingの5場面は8秒指定不可のため10秒×5本、請求対象50秒で計算。音声・編集・保管・転送・税・為替は含みません。

公式入力と料金:
- https://fal.ai/models/fal-ai/bytedance/seedance/v1.5/pro/image-to-video/api
- https://fal.ai/models/wan/v2.6/image-to-video/flash/api
- https://fal.ai/models/fal-ai/kling-video/v2.5-turbo/standard/image-to-video/api
- 料金は上記の末尾/apiを除いた各モデルページ。

## 出力・評価

outputs/fal_comparison/日時_テストID/ に保存。過去の別テストは上書きしません。

- seedance_1_5_pro.mp4 / wan_2_6_flash.mp4 / kling_2_5_turbo.mp4（生成・取得成功時のみ）
- input.png等: 3モデル共通の入力画像
- comparison.html: 3動画、再生/停止/ダウンロード、8項目の手動点数、編集可能な重み
- comparison.json / test_report.md: 結果・実尺・実解像度・生成時間・推定額・エラー・24ケースの費用試算
- state.json: 再開用内部状態（サーバーでは配信しない）

「動画を再生して確認しました」をチェックし、8項目すべてに0〜10点を入力するまで総合点は未評価。点数をAIが決める処理はありません。手動評価はブラウザーに保持し、「手動評価を含むJSONを保存」で採点結果を出力します。素のcomparison.jsonは実行記録を保持します。

## 検証結果と未確認事項

- node test/fal_comparison_test.mjs: 成功。モックで3モデル逐次生成、共通1画像、保存、予算拒否、重複結果の再利用、停止、SDKの有料再送防止、クラッシュ時保護、秘密情報除外、費用計算、HTML内JavaScript構文。
- node test/fal_comparison_browser_smoke.mjs: 成功。隔離Chromeで3カード、8重み、24採点欄、24費用ケース、入力画像、未評価状態、Range配信、内部ファイル拒否を確認。
- 実CLIで単色画像のドライラン成功。node test/frontend_integrity_check.jsも成功。
- 本物のfal画像アップロード、キー認証、モデル生成、実動画の品質、実生成時間、請求額、提供元キャンセルは未確認。有料生成は実行していない。
- モデル選定は実際の合成済み画像と生成結果の人による確認後に行う。現時点で最適モデルを品質面から断定しない。
- 既存のOmni用試作は変更せず、今回の比較からは呼び出さない。工程1〜4・6〜14の本番実装、外部送信、GitHub push、本番デプロイは行っていない。

## カスタム5秒テストの条件

`--profile プロファイル.json`で今回だけのpromptとmodelSettingsを指定できます。既定の共通無音プロンプトは変更しません。変更できる設定は各モデルが対応するgenerate_audio/camera_fixedだけです。尺・解像度等を勝手に変更する指定は拒否します。異なるプロンプト・音声・カメラ設定は別フィンガープリントとなり、既存結果を誤って再利用しません。

2026-11-03、ユーザーが添付3画像による合成と「5秒に変更してテスト」を明示したため、ホテル背景＋みるく＋モーちゃんの合成画像でSeedanceを音声あり1本だけ実行しました。実画像のアップロード、API認証、生成・保存に成功。720×1280、約5.07秒、音声1トラック、生成完了まで約69秒。今回は新たに提示された台詞・環境音に合わせたネイティブ音声であり、既定の無音比較・将来のVOICEVOX制作とは別のテストです。音声ありの公式料金も読み取り検証し、推定0.2592 USD、予約0.3888 USD、予算0.40 USD。実請求額は未取得。

Wan・Klingの実生成は未実行。日本語音声の聴感評価と品質の数値採点は未実施。冒頭・中盤・終盤の映像を確認したところ、左右配置と手振りは維持される一方、終盤の寄りは強めで構図に改善余地があります。詳しい記録はoutputs/fal_comparison/2026-11-03T05-55-38-283Z_cb916c10/に保存しています。
