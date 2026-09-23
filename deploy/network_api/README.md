# ご縁ネットワーク Cloud Run API（検証環境）

このサービスは、紹介先に渡す固有招待URLと、紹介先本人による登録・写真差替え・掲載停止を実際に保存するためのAPIです。既存のローカルSQLiteサーバーや、従来のメモリ上だけのCloud Runサーバーは使いません。

## 保存先

- Firestore: 招待、紹介先の公開情報・非公開連絡先、許諾、素材メタデータ、運営承認状態
- Cloud Storage: 紹介先本人が提出するJPEG / PNG / WebP（10 MBまで）

非公開連絡先と素材本体は、Netlifyの静的ファイルには置きません。招待トークン・管理トークンは256 bit乱数で発行し、FirestoreにはSHA-256ハッシュだけを保存します。

## 公開前の必須設定

1. `goengirl-staging` の請求先アカウントを有効化する（Cloud Run と Storage のため）。
2. Firestore を **Native mode** で作成し、Cloud Storage バケット `goengirl-staging.firebasestorage.app` を有効化する。
3. Cloud Run の実行サービスアカウントに、最小限として `Cloud Datastore User` と `Storage Object Admin` を付与する。
4. 店舗ユーザーと運営ユーザーをFirebase Authenticationに作り、カスタムクレームを設定する。

カスタムクレームの形式は次のとおりです。クライアントが指定する店舗IDは信用せず、このクレームだけで紹介元店舗を決めます。

```json
{ "role": "store_owner", "store_id": "STORE_..." }
```

運営ユーザーは次です。

```json
{ "role": "super_admin" }
```

## デプロイコマンド

Google Cloud SDKが使える端末またはCloud Shellで、リポジトリのルートから実行します。

```sh
gcloud services enable run.googleapis.com firestore.googleapis.com storage.googleapis.com --project goengirl-staging
gcloud run deploy goengirl-network-staging \
  --source deploy/network_api \
  --project goengirl-staging \
  --region asia-northeast1 \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --set-env-vars STORAGE_BUCKET=goengirl-staging.firebasestorage.app,ALLOWED_ORIGINS=https://goen-girl.netlify.app\,https://goengirl.com\,https://www.goengirl.com
```

`--allow-unauthenticated` は、紹介先がログインせず招待URLを開けるために必要です。ただし、店舗／運営用APIはFirebase IDトークンの署名を検証し、紹介先操作は管理URLの高エントロピートークンで限定しています。

デプロイ後に出力されたサービスURLを `js/firebase_config.js` の `cloudRunNetworkApiBaseUrl` に設定してビルド・公開します。URLを設定するまでは、画面は従来どおりローカル検証APIへ接続します。
