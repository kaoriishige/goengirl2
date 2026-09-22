# goengirl-staging 公開・デプロイ手順書（改訂版）

本手順書は、`goengirl-staging` 検証環境へのセキュリティルール反映、Cloud Run APIデプロイ、Netlifyへの会員画面公開、および実機検証手順をまとめたものです。

---

## 1. 料金構造・無料枠・費用増加リスク（重要）

> [!WARNING]
> **「月額0円確定」ではありません。**
> Cloud Run を利用するには、Google Cloud の請求先アカウント（クレジットカード）連携、および Firebase プロジェクトの **Blazeプラン（従量課金制）** へのアップグレードが必須です。

### 検証時の想定料金と各無料枠
少人数（開発者・関係者）でのステージング検証利用であれば、以下の各無料利用枠内に収まる可能性が高い設計です。

| サービス | 無料枠（月次/日次） | 超過時の課金目安 |
| :--- | :--- | :--- |
| **Cloud Run** | 毎月 200万リクエスト<br>360,000 GB秒、180,000 vCPU秒 | 100万リクエストあたり約$0.40 |
| **Cloud Build** | 毎月 120ビルド分（2,500分） | 1分あたり約$0.003 |
| **Artifact Registry** | 毎月 0.5 GB（コンテナイメージ保管） | 超過分 $0.10 / GB / 月 |
| **Cloud Firestore** | 1日あたり 50,000回読み取り<br>20,000回書き込み、1 GiB保存 | 10万回読み取りあたり約$0.06 |
| **ネットワーク外向き (Egress)** | 毎月 1 GB | $0.12 / GB |
| **Firebase Auth** | メール/パスワード認証：無制限・無料 | 無料（SMS認証等を除く） |

### 費用増加リスクと防止対策
1. **コンテナイメージの蓄積放置**:
   - `gcloud run deploy --source` を実行するたびに Artifact Registry にコンテナイメージが保存されます。
   - 無料枠（0.5GB）を超過すると月額数円〜数百円のストレージ費用が発生するため、古いイメージの定期削除またはライフサイクルポリシー（3世代保持等）の設定を推奨します。
2. **インスタンス常時起動設定の誤り**:
   - `min-instances`（最小インスタンス数）を 1 以上に設定すると、リクエストがない時間も課金が発生します。必ず `min-instances=0`（スケール・トゥ・ゼロ）でデプロイしてください。
3. **連続リクエスト・無限ループ**:
   - フロントエンド側の不具合等でAPIへの無限ポーリングが発生した場合、Cloud Run実行時間とFirestore書き込み枠が急増するリスクがあります。
4. **外部からの不正リクエスト・DDoS**:
   - `--allow-unauthenticated` で公開するため、Cloud Run APIエンドポイントは全世界から接続可能です。サーバー側のレートリミットやGoogle Cloud Armor（必要時）の検討を推奨します。

---

## 2. 会員画面の公開先方針（Netlifyを基本方針とする）

会員画面（Webフロントエンド）の公開先は **Netlify を基本方針** とします。

- **理由と利点**:
  - 本リポジトリは既に [netlify.toml](file:///c:/Users/user/Desktop/%E3%81%94%E7%B8%81%E3%82%AC%E3%83%BC%E3%83%AB/netlify.toml) で `publish = "dist"`、301/302リダイレクト、セキュリティヘッダーが完備されています。
  - Firebase Hosting のストレージ・転送量課金枠を消費せず、Netlifyの寛大な無料枠（100GB帯域/月）を活用できます。
  - Firebase Hosting に変更する必然性はなく、Netlifyでの公開が最も安全で実績に合致しています。

---

## 3. ユーザー承認後に実行する手順

### ステップ0: 必須Google Cloud APIの有効化
Cloud Run、コンテナビルド、およびFirestore連携に必要なAPIを一括有効化します。

```bash
gcloud services enable \
  run.googleapis.com \
  firestore.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  iam.googleapis.com \
  --project goengirl-staging
```

### ステップ1: 検証専用最小Firestoreルールの公開
通常の `firebase.json` から誤って未検証の包括ルールで上書きする事故を防ぐため、**検証専用設定ファイル** と **検証専用最小ルール** を明示して適用します。

- **設定ファイル**: `firebase.staging.json`
- **適用ルール**: `firestore.staging.rules`（本人の会員情報のみ閲覧・編集可、ポイント・スタンプ・チェックイン改ざん完全遮断、その他全コレクションデフォルト拒絶）
- **対象プロジェクト**: `goengirl-staging`

```bash
# 検証専用設定ファイルを明示してステージング環境にデプロイ
firebase deploy --config firebase.staging.json --only firestore:rules --project goengirl-staging
```

### ステップ2: Cloud Run サービスアカウントの作成と必要権限の付与
Cloud Run から Firestore へのアクセスに秘密鍵ファイルや固定トークンを一切使用せず、IAMロール（`roles/datastore.user`）による安全な実行環境を構成します。

```bash
# 1. サービスアカウントの作成（未作成の場合）
gcloud iam service-accounts create goengirl-staging-api \
  --description="Service account for Goengirl Staging API on Cloud Run" \
  --display-name="Goengirl Staging API SA" \
  --project goengirl-staging

# 2. Firestore 読み書き権限（Datastore ユーザー）の付与
gcloud projects add-iam-policy-binding goengirl-staging \
  --member="serviceAccount:goengirl-staging-api@goengirl-staging.iam.gserviceaccount.com" \
  --role="roles/datastore.user"
```

### ステップ3: Cloud Run API のビルド＆デプロイ
`deploy/cloud_run` ディレクトリ内のコードを用いてデプロイします。`min-instances=0` を指定し、リクエスト待機時の課金を防止します。

```bash
cd deploy/cloud_run

gcloud run deploy goengirl-staging-api \
  --source . \
  --region asia-northeast1 \
  --project goengirl-staging \
  --service-account goengirl-staging-api@goengirl-staging.iam.gserviceaccount.com \
  --set-env-vars="GCP_PROJECT=goengirl-staging,NODE_ENV=production" \
  --min-instances 0 \
  --max-instances 2 \
  --allow-unauthenticated

cd ../..
```

*発行された `https://goengirl-staging-api-xxxxx-an.a.run.app` を確認します。*

### ステップ4: 会員画面（Netlify）のデプロイ
1. `js/firebase_config.js` の `staging.apiBaseUrl` に、ステップ3で発行された Cloud Run URL を設定します。
2. フロントエンドのビルドとNetlifyへのデプロイを実行します：

```bash
# ビルド実行（dist/ ディレクトリ生成）
npm run build

# Netlify への手動デプロイ（またはGitHub連携による自動デプロイ承認）
# npx netlify-cli deploy --prod --dir=dist
```

---

## 4. 実クラウド（staging）での検証シナリオ

1. **会員登録・初期化確認**:
   - 新規登録を行い、保有ポイントが `0 pt` で始まることを確認。
   - ※既存の検証用会員（`MEMBER_001` 等）が存在する場合、既存ポイントや履歴が消去されない（保護される）ことを確認。
2. **初回チェックイン**:
   - 提携施設を選択してチェックイン実行。
   - サーバー側で認証トークンとGPS・画像が検証され、「初回訪問 100pt」が付与されることを確認。
3. **重複チェックイン防止**:
   - 同日中に再度同じ施設でチェックインを試行し、409エラーとなりポイントが加算されないことを確認。
4. **2施設目のチェックイン**:
   - 次の施設でチェックインを実行し、新たに 100pt が加算されて合計 200pt になることを確認。
5. **ログアウトと再ログイン後のデータ復元**:
   - ログアウト後に再ログインし、200pt とスタンプ・訪問履歴が完全に復元されることを確認。
6. **改ざん防止の検証（セキュリティテスト）**:
   - クライアントから Firestore SDK 直接呼び出しで `points` を書き換えようとした際、Permission Denied（拒否）されることを確認。
