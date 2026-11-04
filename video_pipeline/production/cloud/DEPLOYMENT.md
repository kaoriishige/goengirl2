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
