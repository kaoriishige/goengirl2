# 会員ホーム・利用回数・Stripe月額決済

## 画面

/member/ は9ボタンのホーム。map/cards/stamps/hiroba/talk/alarm/wallpaper/gacha/dramaと会員証・プラン画面へハッシュ遷移。旧 #section-goen-map と #section-plans は新画面へ変換。マップを離れたらiframeを解放しGPS監視を停止。既存素材、既存Firestore会員・店舗データ、紹介・登録フローは削除/変更しない。旧 member.js/hiroba.js の端末内プラン変更や仮実績表示は新ホームから読み込まない。

カード・壁紙は公式画像のプレビュー。獲得履歴はまだ連携していない。スタンプの現地認証連携、公開エピソード未登録のドラマ、仕様未確定のがちゃは専用準備中画面。準備中機能を利用可能と表示せず、架空のカード/スタンプ/ポイントは与えない。

## 回数制限

無料: トーク1日5回（日本時間午前0時リセット）、アラーム3件登録。無効化したアラームも保存件数に含む。削除後は登録枠が戻る。有料側の初期設定はメイト30回/日・10件、アンバサダー100回/日・30件。これは運用初期値として画面にも明示し、member_service/domain.mjsのPLANSで変更できる。無料値はユーザー指定。

Netlify Blobs 11.1.7のstrong readとETag条件付きsetJSONでUIDごとの状態を比較更新。競合時に再読込して制限を再判定し、上限到達を返す。クライアント指定のUID・planは信用しない。Firebase署名検証済みsub/email_verifiedだけで状態を取得。未認証401。有料状態はStripeサーバー通知でしか更新しない。

トークは送信IDと内容hashで二重消費防止、同時実行1件、返信失敗で返却。入力500文字・出力400トークン。OpenAIへは選択キャラクター名と当該入力のみ送信し、store:false。過去会話全文・メール・UIDをプロンプトに含めない。利用回数と直近最大60件の送信状態・返信をサーバー保存し、ログアウトで画面履歴を消す。アラームは端末のローカル時刻・読み上げ音声を用い、この画面が表示されている間だけ動作。キャラクターボイス、ロック中の確実な通知は未対応。

## Stripe接続に必要なNetlify Functions環境変数

- STRIPE_SECRET_KEY: 本番はsk_live_、確認版はsk_test_。値をチャット・GitHubに書かない。
- STRIPE_PRICE_MATE: JPY480/月、税込の継続価格ID。
- STRIPE_PRICE_AMBASSADOR: JPY980/月、税込の継続価格ID。
- STRIPE_WEBHOOK_SECRET: 下記URL用の署名シークレット。
- MEMBER_BILLING_ENABLED=true: キー・価格・Webhook・テスト検証後に有効化。

Webhook URL: https://goengirl.com/api/member-app/webhook

イベント: checkout.session.completed, customer.subscription.created/updated/deleted, invoice.paid, invoice.payment_failed 。署名はStripe公式SDKでraw bodyとStripe-Signatureから検証。previewにliveキーが継承されても課金は有効化しない。本番はtestキーで課金しない。確認版の会員データはdeploy-specific store、本番はsite-wide storeに分離。

請求価格はサーバー指定。Checkout作成前に価格480/980・JPY・月次・数量を検査。顧客/Checkoutはidempotency keyと30分の処理中状態で重複防止し、既存契約があれば契約管理へ誘導。支払い成功URLへのアクセスでは権限を付けない。署名検証後にStripeから最新subscriptionとinvoiceを取得し、active・請求paid・価格一致・有効期限内の場合だけ権限を付与。過去/重複イベントが解約状態を復活させない。請求失敗・解約・期限切れは無料権限へ。契約変更/解約はStripe Billing Portal（Stripe管理画面で商品変更・解約を有効化して設定）。

## トーク接続

OPENAI_API_KEYは既存Netlifyキーを使用可能だが、MEMBER_TALK_ENABLED=trueを設定するまで外部APIを呼び出さない。モデルはMEMBER_TALK_MODEL、未指定gpt-4o-mini。API・決済のテストはモックで実施し、有料の生成や本番決済は行わない。

## 検証

node --test test/member_app_test.mjs
node test/member_app_browser_test.mjs
npm run build
node test/build_security_test.js

会員API11件（認証、UID分離、同時操作、無料トーク5回、返却、JST、3アラーム、有料ゲート、署名、価格、二重課金防止）。実Chromeはローカルテスト認証＋会話応答で9画面、画像プレビュー、3画面幅、5回/3件上限・誘導、ログアウト時の消去を検証。テスト認証はローカルHTTPテストサーバーだけで注入し、Netlify関数には含めない。

Stripeテスト/本番キーは未登録、実Stripe Checkout・カード支払・Webhook配送・契約管理のエンドツーエンドは未実施。実ユーザーによるGoogleログインと永続保存は本番での操作確認が必要。

参考: https://docs.netlify.com/build/data-and-storage/netlify-blobs/ / https://docs.netlify.com/build/functions/api/ / https://docs.stripe.com/events/manage-webhook-endpoints / https://docs.stripe.com/billing/subscriptions/build-subscriptions
