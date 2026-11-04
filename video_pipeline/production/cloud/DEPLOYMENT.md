# 本番配置の記録（2026-11-03 日本時間）

- Project: goengirl-95ce6 / asia-northeast1
- 管理画面: https://goengirl.com/admin/production.html
- API: https://goen-video-api-bygbxplwfa-an.a.run.app
- Job: goen-production（1タスク・並列1・再試行0・1800秒・4CPU/8GiB）
- 非公開バケット: goengirl-95ce6-video-private。uniform access、公衆アクセス防止enforced、公開IAMなし。
- Firestore: goen_production_control。既存の店舗データとルールは変更なし。
- 実行アカウント: goen-video-api / goen-video-worker / goen-video-build。fal秘密情報参照はworker、CSRF参照はapiに限定。
- Cloud Runへのインターネット到達用allUsers呼び出し許可は個別にユーザー承認済み。API内はFirebase Google署名・project・provider・メールを検査し、goengirl.ipc@gmail.comのみ許可。
- 有料生成disabled、月間予算0 USD。予算を設定して有効化するまで映像生成の送信なし。
- Netlify: goen-girl / bca2fbf1-1252-4e32-9f87-befee1942fd2。最終デプロイ6ae9910590cf023edd12287f。

## 実機テスト

Cloud Build c982b9a6-ca04-4576-806b-9d3e298e0033で両イメージと実VOICEVOX/FFmpegテストに成功。

Cloud Run実行goen-production-jlbmrで許諾付き店舗写真と2キャラクターの合成、Firestore prepared保存、539559 bytesの合成PNGを非公開GCSへ保存。SHA256照合付き再取得に成功、匿名取得403。

Cloud Run実行goen-production-88tmpでVOICEVOX0.26.0、話者2/3を実合成し、字幕付き720x1280・5秒・音声1トラックへ編集成功。有料API呼び出し0。

Cloud Run healthz200、無認証・不正トークンの管理API401。Netlifyの新管理画面と中継APIは未ログイン時にログインへ302。署名検査・CSRF・重複実行・月間予算・非公開Range動画・版に紐づく承認・固定接続先のテスト成功。frontend_integrity_checkとChromeでの模擬制作操作も成功。実ユーザーの本番Googleログイン後の画面確認は別途必要。

## 境界と運用

Netlifyの環境変数API更新が403のため、秘密情報ではない検証済みAPI URLをproduction-control.mjsの既定値に固定。将来PRODUCTION_WORKER_URLがあれば優先。

Google Cloud CLIのOAuthトークンはFirebase Web用ではなく、実管理画面ログインの代替にはできなかった。認証条件は緩めていない。

CSRF初回版がバイナリで起動失敗したためUTF-8の暗号学的乱数文字列へ訂正。version1無効化、version2で起動成功。

承認は運営者が店舗側・紹介元からの受領を記録する方式。外部本人認証付き承認URL・通知・SNS投稿・定期起動は未設定。管理画面から明示的に制作開始する。

GitHub pushは実行していない。

## 固定イメージ

API: asia-northeast1-docker.pkg.dev/goengirl-95ce6/goen-video/api@sha256:2b6455f921e402db7f067217c41fe1bd0b8337f2ed0268bf1194b667033669c8

Worker: asia-northeast1-docker.pkg.dev/goengirl-95ce6/goen-video/worker@sha256:d3f324dba8a97da4eaeab7d698b143321fe6d8cc7b76555c482e3510a35ccb70


# 更新記録（2026-11-04）

- 実行中の制作コード: GitHub ff5209ad8088ac340d88c801dbe0847d50699aae。
- 手動入力・非公開写真保存・工程別承認・MiniMax 768p・VOICEVOX音素口形同期を含むAPI/workerへ更新。
- Cloud Build: 1d21bde7-4bbb-4074-bfa8-d596eb6c4ccd。API/workerのビルドとLinuxコンテナ内の合成・音声・口形・768p編集検査に合格。
- API ready revision: goen-video-api-00002-8x7、最新リビジョンへのトラフィック100%。
- API image: asia-northeast1-docker.pkg.dev/goengirl-95ce6/goen-video/api@sha256:00964c4f6db29f82374d253a7ca1cbd734dc300c1e57c6795d363ce53a109f9d
- Worker image: asia-northeast1-docker.pkg.dev/goengirl-95ce6/goen-video/worker@sha256:bcab3a0b47ed36928184ac2e03154735c03feff67a44c1479e30827ab10dced3
- VOICEVOX 0.26.0。発話中のみるく19フレーム・モーちゃん27フレームの口形適用抜け0。768×1366、音声1トラック、有料生成API呼び出し0。
- API/workerとも有料動画生成disabled、台本API disabled、自動実行disabled、月間上限0。minInstanceCount0、workerタスク1・並列1・再試行0を維持。
- 既存サービスアカウント・秘密情報参照・非公開バケットの保護を維持。IAM権限の追加は行っていない。
- /admin/production-api/healthz は200。未認証のsession/stores/jobsと不正トークンは401。
- 新workerを実際に起動し、台本未承認による拒否と成果物0をログで確認。その後、一時テストデータの台本を承認してprepareのみ実行し、手動写真の取得・Pillow合成・非公開保存・ハッシュ一致を確認。画像の匿名取得は403。
- テスト専用の2レコードと画像・状態ファイルは検査後に削除済み。既存店舗の情報や成果物は変更していない。
- Netlifyはff5209a、deploy 6aeab4ee6b4d3fabd5953a13 がready。
- 管理者本人のGoogleログインからの実画面操作は今回未確認。Cloud用認証情報をFirebaseログイン確認へ転用する追加試験は、自動承認レビューが資格情報の用途不一致の懸念で拒否したため実施していない。認証を緩める変更はしない。
- 更新前構成・ビルド結果・検査結果のローカル記録はscratch/cloud_update_20261104*.json。秘密値やログイン用トークンは出力・コミットしていない。

今回見つかった更新ツールの問題も修正: Cloud Run JobのPATCHにはupdateMaskを付けない。新規ビルド開始時には前回のSUCCESS・イメージ結果を解除し、古い成功結果で誤って反映しない。
