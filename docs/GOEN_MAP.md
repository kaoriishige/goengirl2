# GO縁マップ：構成・ローカル検証・公開準備

2026-11-04。今回の作業はローカル開発・検証まで。GitHub push、Netlify本番デプロイ、Firebase本番の読み書き、Cloud Run作成、有料サービス契約は行っていません。

## 1. 技術と構成
- MapLibre GL JS 5.6.2 / OpenFreeMap liberty。実際の道路・建物・地名をベクトル描画。公式著作権表示を維持。
- goen-map/provider.mjs と config.js に配信元を隔離。style.jsonは配色テーマ。既存のバニラHTML/JS構成を維持。
- map_service/：Node.js 24・標準モジュールだけの独立API。Cloud Run用Dockerfile。Firebase IDトークンをRSA署名・発行元・audience・期限で検証。
- Firestore RESTトランザクション用Repositoryと、ネットワーク接続しないMemoryRepositoryを分離。
- Netlify Edgeの中継・共有用OGP。GOEN_MAP_API_URL未設定なら503と明示。
- 新規フレームワーク移行、既存紹介登録フロー改変なし。

## 2. 作成・変更ファイル
新規：goen-map/{index.html,map.css,map.mjs,config.js,provider.mjs,style.json,client.mjs,store.html,store.mjs,videos.html,videos.mjs,history.html,history.mjs,cards.html,cards.mjs,manage.html,manage.mjs}。
新規：map_service/{repository.mjs,auth.mjs,domain.mjs,api.mjs,panel.mjs,panel_match.py,fixtures.mjs,server.mjs,Dockerfile}。
新規：netlify/edge-functions/goen-map.mjs、test/goen_map_test.mjs、test/goen_map_browser_test.mjs、test/goen_map_panel_test.py、test/goen_map_firestore_test.mjs、本書。
変更：scripts/build_frontend.js（goen-mapだけを公開対象に追加）、netlify.toml（新規パスの中継・OGP・カメラ/GPS/CSP設定）。既存ディレクトリの認証・公開設定は変更しない。
既存のspot、shared_network_spots保存処理、adminの紹介先詳細/削除、partnerの連携フロー、memberのポイント処理、Firestore rulesは未変更。

## 3. 地図表示
実OpenFreeMapを取得し、ChromeのWebGLで表示。1440×1000・390×844・320×740で横はみ出しなし。日本語地名、道路、地図操作、実地図上のマーカー描画を確認。追加テキストレイヤーは配信側のNoto Sans Regularを明示し、フォント不一致でGeoJSONタイルが描画されない問題を修正。
地図障害時にも店舗一覧を残す。再読み込みの案内あり。元ポスターと同じイラスト街並みを再現した画像地図ではなく、正確な地理情報をパステル配色で表示する地図。

## 4. GPS
利用者が現在地ボタンを押したときだけwatchPosition。現在地マーカー・追従・手動移動時の追従解除・現在地に戻る・精度と方向表示に対応。タブを隠す/ページを離れると追跡停止。一時的な測位不能は再測位を待ち、拒否時は停止。位置履歴をサーバーへ送信しない。チェックイン時のみ測位データを検証し、画像・GPS生値は保存しない。
Chrome位置情報シミュレーションで移動・精度更新を確認。実機の歩行、iPhone/Safari、Android、GPS誤差・屋内環境、OSのバックグラウンド挙動は現地検証が必要。

## 5. 店舗マーカー・対象地域
ご縁ガール設置店はピンク、紹介店は緑のひし形、設置店には登録済み公式画像を重ねる。共通画像の取得を共有し、表示用64pxに縮小してテクスチャメモリを抑制。店舗IDはproperties.idに保持し、地図エンジン内部IDと分離。クラスタ表示・展開、店舗名/住所/業種/地域/店舗区分の検索・絞り込みを実装。
関東7都県・東北6県の13都県を検索欄に設定。全国データの登録・表示を妨げない。全国展開時は地域選択肢の追加のみで対応できる。初期実店舗の自動公開はしない。
1,003店舗のMemoryRepositoryで両区分を含む公開抽出と個人情報除外を検証（計測約74ms、クラウド応答時間の保証ではない）。実クラウドの1,000店舗負荷と低性能スマートフォンのFPSは別途検証する。

## 6. 設置店紹介ページ
/goen-map/store.html?id=恒久店舗ID。店舗名・業種・公開写真・紹介文・住所・電話・営業時間/定休日・公式サイト・予約・SNS・公式キャラクター・動画・チェックイン案内。欠落項目は非表示。元台帳を二重作成せず、storesまたはshared_network_spotsを参照し、map_store_settingsは公開設定・座標・運用権限だけを保持。
画像は公開許可済みURLのみ。認識用パネル元画像と公開マーカー画像を分離。既存の非公開素材・担当者連絡先をそのまま公開しない。管理フォームで予約URL・写真ギャラリー・ロゴ・SNS・おすすめ・アクセス案内も編集可能。店舗名・住所・業種は元台帳を使用し、この管理画面から元台帳を書き換えない。

## 7. 紹介店紹介ページ
設置店と同じ恒久URL体系。独立プロフィール・写真・最大3本の動画、QRチェックインと初回50P案内。パネル設置は不要。紹介先master内の旧データにも対応し、deleted_idsにある店舗は表示・チェックイン対象から除外。
管理画面の台帳選択も個別ドキュメントとmaster内のレガシーデータを統合し、重複/削除済みを除外してページ分割。既存台帳の承認状態・座標の移行手順は本番前に確認する。

## 8. 動画再生
専用ページ /goen-map/videos.html?id=店舗ID。20件ずつ追加読み込み。クリック時のみYouTubeのyoutube-nocookie埋め込みまたは承認済みassetsのMP4プレーヤーを生成。無料会員に有料加入を強制しない。iframe HTML・javascript URL・認証情報入りURL・未許可配信元は拒否。サムネイル・タイトル・説明・公開日・表示順に対応。
APIとUIの登録・一覧は検証済み。既存公開MP4の実再生をChromeで確認。実際のYouTube再生許可、外部動画の権利、公開済み実店舗動画の全件再生は未検証。新着順・表示順はサーバー側で並び替え、同順のIDをタイブレーカーにしたカーソルを使用。Firestore上の必要な索引とページングはステージング検証が必要。

## 9. 設置店の動画件数
人工的な件数上限なし。テストで25件登録し、20件＋5件でページ分割を確認。動画ファイル自体はAPIへアップロードせずURLを管理し、GitHubに大量保存しない。無制限は掲載件数の意味で、保存容量や通信費の無制限ではない。

## 10. 紹介店の3本制限
動画メタデータとvideoCountを同一トランザクションで更新。4件の並行追加でも3件まで。削除後は再追加可能、既存動画の編集は件数を増やさない。再生回数制限なし。他店編集は署名済みstore_owner/store_idを照合して拒否。
設置店から紹介店へ変更するとき、3本超なら管理者の確認が必要。動画を削除せず公開停止にして審査フラグを残す。再公開前に管理者が3本へ整理すること。

## 11. パネル画像認識
GPS距離・精度・時刻をサーバーで検証後、OpenCV ORB＋特徴点比率テスト＋RANSACを実行。全体の射影形状、十分なインライア、店舗ロゴ/ご縁ガールロゴの最低2領域の一致を要求。参照画像は専用非公開GCSバケットから実行時に読み、SHA256を検証。公開URLやAPIレスポンスに参照画像の保管先/ハッシュを出さない。撮影/参照画像はメモリのみ。
合成テスト8件：同一・角度・縮小・暗さ・軽いぼけは成功、別画像・白紙・店舗ロゴ欠落は拒否。合成テスト内の期待結果一致は8/8。実環境の認識成功率・誤認識率を示す統計ではない。実パネル、反射、遮蔽、別店舗に似たパネル、写真の再撮影、GPS偽装の現地試験が必須。セキュリティ上、地図のチェックインは初期停止。

## 12. QR
運営専用の発行・更新・無効化API。暗号学的乱数32byteの推測困難トークンを使用し、DBにはSHA256だけを保存。URLのfragmentで受け取り、直ちにhistory.replaceStateで消す。店舗IDだけでは付与不可。署名済みFirebase UIDとQRハッシュで検証。再訪0P・更新後の古いQR拒否・未ログイン拒否を検証。
QRコード画像は管理画面で生成。端末のBarcodeDetector対応時のみブラウザー内読取、非対応時はスマートフォン標準カメラの案内。実店頭QRの読取は未検証。固定QRのコピーによる遠隔利用リスクは残る。必要に応じ動的QRや異常検知を導入する。

## 13. ポイント・二重付与
最新開発指示書に従い初回パネル300P（アカウントで1回）、以後はJSTの店舗別1日100P、紹介店は店舗別一生涯初回50P。残高users、既存のusers/{uid}/point_transactionsとstamp_book、daily_checkinsを使用。店舗設定と失効状態をトランザクション内で再読込。スタンプは初訪問だけ別記録し、カードは自動付与しない。
同一店舗20件の同時送信で300Pが1回だけ、異なる2店舗の同時初訪問で300P＋100P、翌日100P、紹介店並行処理50Pのみを確認。MemoryRepositoryに加え、demo-goen-map専用Firestoreエミュレーターでも実RESTトランザクションの同時処理を検証。Firestore本番は未接続。取引内読取は公式SDKと同じbatchGetを使用。ステージングでの追加検証は必要。
重要：/touch/の先行登録500Pという案内と、今回の指示書の300Pには運用上の差がある。今回APIは指示書の300Pを実装し、LINE先行登録者の照合・500P適用は実装していない。有効化前に対象判定と既存履歴移行の仕様を確定する。

## 14. Firebaseとの連携
接続先projectはgoengirl-95ce6固定。Cloud Runの専用サービスアカウントでREST APIに接続。ローカルは明示的なGOEN_MAP_DEMO=1のときのみ起動し、MemoryRepositoryを使用。Cloud Runでデモ起動は拒否。既存stores/shared_network_spotsは読み取りのみ、元台帳に書き戻さない。
新規map_store_settings / map_audit / map_rate_limits / map_store_ownersは既存Firestoreルールのデフォルト拒否でクライアント直接アクセス不可。既存users・point_transactions・stamp_book・daily_checkinsもポイント直接書き込み禁止を維持。サーバーはAdmin相当のIAM権限なので、専用SAの権限/接続先とAPI認可の検証を必ず行う。
既存会員ページ自体の旧100Pチェックインは今回変更していない。旧経路と新APIの併用、初回フラグ、残高/UID一致、匿名認証復旧、LINE紐付けの移行を確認するまで新APIを有効化しない。

## 15. MapTiler移行
1. 開発環境のgoen-map/config.jsでproviderをmaptilerへ変更。
2. MapTiler側でブラウザー用キーを作成し、許可ドメイン・利用上限を設定。キーは秘密サーバーキーを流用しない。
3. maptilerKeyに公開用途のキーを設定。provider.mjsはstreets-v2/style.jsonへ切替。
4. 店舗ID・Firestore・GPS・画面のコードは同じものを使用。スタイルのglyphs/sprite/sourceは配信側JSONを利用。追加レイヤーのtext-fontも配信側との互換性を確認する。
5. 自動テストでURL切替・キー未設定拒否・属性/著作権維持・テーマ変換を確認済み。実キーを使ったMapTilerタイル描画は未実施。キーを契約・登録していない。
6. MapLibre＋MapTilerはAPIリクエスト課金。MapTiler SDK JSのセッション課金へ移行するには地図エンジン初期化層をSDKへ変更する。URLだけの変更ではセッション課金にならない。
7. OpenFreeMapへ戻す場合はproviderをopenfreemapに戻す。
公式： https://openfreemap.org/quick_start/ 、https://maplibre.org/maplibre-gl-js/docs/API/classes/GeolocateControl/ 、https://docs.maptiler.com/guides/account/sessions-vs-requests/

## 16. 運用費用
OpenFreeMap公開配信はAPIキー不要で利用。Cloud RunのCPU/メモリ/実行時間、Firestore読み書き、専用非公開Storageの保存/転送、Netlifyプラン・Edge利用量により料金が発生し得る。動画をYouTubeへ埋め込む構成では自前の動画転送量を抑えられるが、外部サービス条件・権利確認は必要。
独自動画アップロードは未実装。MapTilerも未契約。固定の月額金額や完全無料を保証しない。実店舗数、DAU、平均地図操作数、動画容量、画像照合件数を測って予算アラートと上限を設定する。
公開店舗一覧は読み込みごとに台帳と設定をページ単位で読む。大規模公開前に安全な公開プロジェクションキャッシュ/検索範囲制限を導入し、削除・非公開化の即時反映も検証する。レート台帳の期限付き削除は別途設定する。

## 17. 未完成・検証待ち
- 実Firebase/Cloud Run/Netlifyの配置、IAM、専用非公開バケット、公開店舗の移行と座標確認。
- 実店舗GPS・実パネル・実QRによる現地検証、iPhone/Android実機、攻撃/再撮影・GPS偽装試験。
- LINE登録とFirebase会員の紐付け、先行500P、旧100P経路との統合・移行。
- 運営既存メニューからのリンク、店舗担当者への地図専用編集権限付与の運用、公開画像アップロード・既存非公開素材を公開にする承認フロー。
- 地図状態の復元は同一タブのsessionStorage。実機ナビゲーションの履歴/複数タブ確認は必要。
- カードはプレビューとstore.cardIds連携枠のみ。正式な獲得条件・図鑑の付与、期間限定/レアリティは未実装。
- 地域スタンプの実データ移行・地域進捗集計、PWA/オフライン対応は追加課題。
- 大規模クラウド負荷、課金見積もり、監視/TTL、セキュリティ監査、コミュニティ有料認可の既存仕様整合。

## 18. 本番前の確認・起動方法
ローカル（PowerShell）：
```
$env:GOEN_MAP_DEMO='1'
node map_service/server.mjs
```
http://localhost:9335/goen-map/ に架空の3店舗を表示。本番用店舗として使わない。状態は再起動で初期化する。

検証：
```
node --test test/goen_map_test.mjs
node test/goen_map_browser_test.mjs
node test/goen_map_firestore_test.mjs
python test/goen_map_panel_test.py
npm run build
node test/build_security_test.js
```

公開するには事前承認のうえ、専用SA・Cloud Run（map_service/Dockerfile）・非公開参照パネルStorageを配置し、NetlifyのGOEN_MAP_API_URLへCloud Runのhttps://...run.app/を登録。秘密はGitHubへ置かない。初期GOEN_MAP_CHECKINS=disabledを維持する。管理画面で実台帳IDを選び、公式座標・公開写真・許諾・店舗区分を確認してから公開設定を行う。

受入基準は段階別。第1/2段階のローカル表示・管理・制限、3/4段階のコア計算・スタンプ重複防止は検証できたが、第3段階の完成条件「実際の現地チェックイン」と第5段階の本番負荷・監査は未達。全体を本番完成と扱わない。承認された検証環境と現地テストで残項目を確認後に公開する。

## 最終検証記録
サーバー/認証/データ/Netlify単体テスト19件合格。実OpenFreeMapのChromeテスト（1440/390/320px、GPS模擬更新、マーカー描画、店舗詳細、カード、地図配信遮断時の店舗一覧）合格。合成パネル8ケース合格。npm run build（必須frontend_integrity_check含む）合格。既存build_security_testは22件合格。Cloud Runは画像処理のメモリ上限を考慮して初期concurrency=1・メモリ1GiB以上を推奨し、負荷測定で調整する。OpenCVは入力の展開ピクセル上限を設定済み。

費用の一次資料：[OpenFreeMap](https://openfreemap.org/)、[Cloud Run料金](https://cloud.google.com/run/pricing)、[Firestore課金](https://firebase.google.com/docs/firestore/pricing)。MapTilerの課金方式は[公式説明](https://docs.maptiler.com/guides/account/sessions-vs-requests/)を参照。

店舗担当者権限：管理画面から運営だけがFirebase UIDに店舗別の編集権限を付与/解除可能。map_store_ownersをAPI側で確認し、クライアントから権限変更不可。既存の署名済みstore_owner/store_idも対応。会員プラン・既存管理権限・Firebase custom claimsを変更するものではない。
Firestoreエミュレーター追加検証：本番への接続を拒否するfetcherを使用し、専用ローカルプロジェクトで同時付与・別店舗同時初回・会員のtimestamp/ニックネーム保持・実カーソルページングを確認。

権限解除は署名済み旧store_ownerクレームより優先する店舗別denyも記録し、古いIDトークンを保持した担当者が編集を続けられないよう検証。

最終の追加確認：ローカル管理画面で公開設定保存・動画登録・QR発行を操作し、既存公開MP4の再生時刻が進むことを確認。テスト時のみ仮の運営認証を使い、本番APIの認証処理を変更していない。


## 2026-11-05 那須塩原市・大田原市・那須町の一般施設ガイド

- 開発URL: http://localhost:9335/goen-map/ 。上部の「3市町全体／那須塩原市／大田原市／那須町」で切替。
- 一般施設は那須塩原市214件、大田原市144件、那須町203件、計561件。役所・駅・図書館・公園・病院・寺社・観光施設等。那須ハイランドパーク、那須どうぶつ王国、栃木県なかがわ水遊園等を含む。掲載は網羅的な施設台帳ではなくOSM登録状況に依存する。
- 実際の道路・施設座標を維持。施設カテゴリー別のCanvasイラストと名前を表示し、区域参考線を重ねる。ズームに応じて重なるアイコンや名前は間引かれる。全建物の外観を描き起こした絵地図ではない。
- 検索・種類「公共・観光施設」・市町・カテゴリーで絞込。施設詳細からOSMの位置を確認できる。一般施設のプレビューにはポイントやチェックイン操作を設けない。
- 既存参加店舗は別ソースで維持。ローカルの3件の参加店舗は引き続き明示的な架空テスト。一般施設を紹介先台帳へ登録・同期しない。
- 元データ、ライセンス、取得日は goen-map/data/SOURCES.md と GeoJSON のメタデータ。生成スクリプト scripts/refresh_goen_landmarks.mjs、専用依存 map_service/tools/ 。地図上にもOSM/Geoshape帰属を表示。
- データ・フィルター新規テスト3件＋既存API等19件成功。実Chromeで3市町切替、那須どうぶつ王国検索・一般施設詳細、施設マーカー描画、1440/390/320px、既存店舗表示・GPS・動画・地図配信エラー時の一覧を検証。npm run build（既存整合性検査含む）と公開範囲セキュリティ22件成功。
- 本番公開、GitHub push、本番店舗・ポイントの変更は未実施。


## 2026-11-06 市町村連動・住所検索・立体表示

- 都県選択に連動する市町村欄を追加。市町村名は国土地理院の市町村コード一覧から取得した静的データ（全国分、UIは既存の関東・東北13都県）。3市町以外も選択できるが独自一般施設561件の対象範囲は変わらない。既存の配信地図には地域外も表示される。
- 「住所から探す」を開いて送信すると地理院の住所検索へ問い合わせ。住所候補を最大10件、代表位置に専用マーカー。入力ごとの自動送信はしない。12秒タイムアウト・候補検証・中断/古い結果の破棄・空結果/通信障害案内あり。住所結果は代表地点であり入口等は現地確認。住所検索はポイント認証やチェックイン判定には使用しない。
- 初期ピッチ48度、立体/平面切替ボタン。実際の建物形状とrender_height等で立体描画し、欠落値は表示用高さで補う。彩色と陰影を付けた建物、森林の木模様、施設の奥行きイラスト。全棟の実測高・写真同等の外観や添付絵そのものを保証するものではない。
- データ・住所検証テスト3件、既存22件、実Chromeの都県→市町村連動、地理院への実住所検索（那須塩原市共墾社）、48度/平面切替、既存3画面幅・GPS・検索・動画を確認。ビルド整合性と公開範囲検査成功。GitHub push・本番API配置は未実施。


## GPS中心の会員マップ

検索欄・県/市町村/カテゴリー・住所検索を非表示。既存登録データと一般施設描画は維持。青い歩行者マーカーに置換し、位置更新を850msで補間。位置・精度・移動量または端末speedで歩行表示。精度60m超や微小変動は歩行判定から除外し、通知が止まれば6秒で待機。誤差を含む表示演出であり実際の歩行状態の保証ではない。追跡停止・ページ非表示で監視とアニメーションを停止。一時的な測位エラー時は演出のみ停止し、90秒以内の前回測位との比較を維持。位置履歴をサーバーに送信・保存しない。実GPSは明示ボタンとブラウザー許可で開始。

単体2件と実Chrome模擬GPSの移動・待機・停止・追従・検索非表示・320/390/1440pxを確認。実際に屋外で歩く端末テストは未実施。


### 公共施設名の公式データ補完（2026-11-07）

OpenData 那須の3市町108分類を照合。対象1,407行と現行公式施設案内を統合し、1,076件の公式公開施設レコードを追加。既存OSMと重複排除後の一般施設は1,480件。「くるる」の通称検索・正式名称と位置を照合し、みるるの移転先に補正。施設名は街区拡大時に独立した文字レイヤーでも表示。一般施設はチェックイン権限を付与しない。更新方法・出典・網羅範囲と位置未確認の残件は `goen-map/data/SOURCES.md` を参照。
