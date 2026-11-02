# 店舗・写真の保存方式と検証結果

2026-11-02

## 保存の正本

- 店舗情報: Firestore shared_network_spots/{spot_id} の個別文書。
- 元画像: Cloud Storage spots/{spot_id}/assets/{SHA-256}.{拡張子}。新規に選択した元ファイルのバイト列を保持する。
- 文書にはダウンロードURL、Storageパス、SHA-256、元ファイル名、サイズ、形式を記録する。Base64画像や端末内blob URLを正本にしない。
- 画像アップロード後に保存サイズ・メタデータ・実際のダウンロード内容のSHA-256を確認し、その後にFirestoreトランザクションを確定し、サーバーから読み戻す。途中で失敗した場合は完了にしない。
- 既存master文書の履歴・削除済みIDは保全する。新規店舗を巨大な単一配列へ詰め込まない。運用・参加企業側は既存の個別文書同期を使用する。
- 端末localStorageはキャッシュであり、容量不足でも保存済みクラウドデータをメモリから閲覧する。
- 写真の追加・差し替え・削除・店舗登録の再試行は同じ店舗IDとハッシュを使用する。削除済み店舗の再作成は拒否する。写真削除は台帳の参照を削除し、元オブジェクトを自動破壊しない。

## 対応箇所

共通処理は js/spot_media_store.js。登録画面 spot/spot.js、運用管理 admin/index.html と admin/js/goen_network_manager.js、参加企業 partner/js/partner_spots_list.js から利用する。各HTMLは共通処理を先に読み込む。

## 検証

本番と分離した demo-goengirl-media、Firestore 127.0.0.1:18080、Storage 127.0.0.1:19199 を使用。本番データへのテスト書き込みは行っていない。

- test/spot_media_store_test.mjs: 元ファイル保持、旧1MB上限を超える画像、重複利用、保存拒否、DB失敗、削除保護、別名フィールド、旧Base64からの移行。
- test/spot_media_emulator_scale_test.mjs: 1,000店舗・3,000枚のPNGを保存し、独立Firebaseクライアントから全件を取得。3,000枚のサイズとSHA-256の一致を確認。1店舗8枚の合計1MB超、通信中断時の再試行、同時追加、失敗時の成功誤表示防止も確認。
- 最終版の規模試験: 445秒。試験時ソースSHA-256は outputs/spot-media-emulator-report.json に記録。
- test/spot_media_portal_reload_test.mjs: 空キャッシュの端末から専用トークンでサーバー取得。削除済み店舗・通信失敗も確認。
- test/spot_media_browser_smoke.mjs: 実登録フォーム、Firebase compat SDK 10.12.0、原本PNGの保存とImage.decodeによる描画。32×32、134バイトの元PNGが同じサイズ・形式で保存されて表示できることを確認。
- test/network_deletion_regression_test.js: 全削除・個別削除・古い端末からの復活防止・容量不足・参加企業同期。
- frontend_integrity_check、ログイン試験、spot_photo_view_test、build_security_testも成功。

## 実行

Java 21のPATHを設定後、プロジェクト直下で次を実行する。demo以外のプロジェクトへテストを向けない。

    npx firebase-tools emulators:start --project demo-goengirl-media --config firebase.media-test.json --only "firestore,storage"
    node test/spot_media_store_test.mjs
    node test/spot_media_emulator_scale_test.mjs

ブラウザー試験は専用の隔離Chrome（デバッグポート9331）とlocalhost:9322の静的プレビューを使用する。CSP・loopback許可・Firebase設定の差し替えはテストブラウザー内だけに適用し、本番設定や通常ブラウザーの権限は変更しない。本番Firebase API・Cloud Run・既存APIへのテストリクエストは遮断する。

## 限界と公開状態

- 試験はエミュレーターと隔離ブラウザーによる検証であり、本番負荷試験ではない。
- すでに画像本体が失われている過去のメタデータから画像を復元することはできない。元画像の再追加が必要。
- 実バケットの既存画像パスへの読み取り確認だけを行った。本番での新方式のアップロードは、実際の元画像で確認する必要がある。
- この修正のGitHub pushと本番デプロイは未実行。
