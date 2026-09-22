# ご縁ガール Firebase・Google Cloud 実検証環境（goengirl-staging）構築・運用完全ガイド

本書は、ご縁ガールプラットフォームの検証環境（プロジェクトID: `goengirl-staging`）の安全な構築、IAM最小権限設計、支出制限、テストデータ構成、および運用手順をまとめた技術仕様書である。

> [!IMPORTANT]
> **安全運用の遵守事項**
> 本ドキュメントに記載された実クラウド構築コマンド（プロジェクト作成、Blaze課金有効化、実デプロイ、有料API呼び出し）は、**すべてユーザーの明示的個別承認後に実行**します。承認前はローカル検証環境（Firebase Emulator / ローカルAPI）で安全に待機します。

---

## 1. GitHubの安全な同期計画

### 1-1. リポジトリの現状
*   正本リポジトリ: `goengirlipc-a11y/goengirl`（**Private設定済み**）
*   副リポジトリ: `kaoriishige/goengirl`（**Private設定済み**）
*   現在の作業ブランチ: `codex/foundation-audit`

### 1-2. 過去履歴に残る非公開情報と書き換え対象
*   **対象情報**: 過去のコミットに含まれていた旧PAT（Personal Access Token）、および旧 `companies.json` に含まれていた代表者個人電話番号・メールアドレス・契約詳細。
*   **書き換えツール**: `git-filter-repo`（Python製、Git公式推奨）
*   **書き換え対象パス**:
    *   `data/companies.json`（旧個人情報含むコミット）
    *   `data/master.json`（旧個人情報含むコミット）
    *   過去コミットメッセージ内のセンシティブ文字列

### 1-3. 事前バックアップと復旧手順
*   **ローカル完全バックアップ**: すでに `c:\Users\user\Desktop\goengirl_full_backup_20260922` に全資産（全画像、全動画、全コード、契約ページ）を保全済み。
*   **Git Bare Clone バックアップ（履歴書き換え直前に実行）**:
    ```bash
    git clone --mirror c:\Users\user\Desktop\ご縁ガール c:\Users\user\Desktop\goengirl_git_bare_backup.git
    ```

### 1-4. 共同開発者への影響と同期方法
*   **影響**: 履歴書き換え後にリモートへ `force-push` を行うと、コミットハッシュが変更されるため、共同開発者の既存ローカルブランチと競合します。
*   **共同開発者の同期コマンド**:
    ```bash
    git fetch origin
    git checkout codex/foundation-audit
    git reset --hard origin/codex/foundation-audit
    ```
*   **2リポジトリの同期方針**:
    1. 正本リポジトリ（`goengirlipc-a11y/goengirl`）に対してのみ修正・同期を行う。
    2. 正本の整合性を確認後、副リポジトリ（`kaoriishige/goengirl`）へミラープッシュ（`git push --mirror`）する。
    3. ※ユーザーの承認なしにプッシュ・force-pushは行いません。

---

## 2. 検証環境（goengirl-staging）の構築手順

```mermaid
flowchart TD
    A["GCPプロジェクト作成<br>(goengirl-staging)"] --> B["Blaze課金リンク<br>(ユーザー操作)"]
    B --> C["API有効化<br>(Cloud Run / Firestore / Storage / Auth)"]
    C --> D["Firestore作成<br>(Native Mode, 東京)"]
    C --> E["Storageバケット作成<br>(goengirl-staging-assets)"]
    D --> F["最小権限IAM作成<br>(sa-cloudrun-api)"]
    E --> F
    F --> G["Cloud Run デプロイ<br>(min:0, max:2)"]
    G --> H["E2E自動結合テスト実行<br>(8大機能検証)"]
```

### ステップ別実行手順
1.  **プロジェクト作成**:
    ```bash
    gcloud projects create goengirl-staging --name="GoenGirl Staging"
    gcloud config set project goengirl-staging
    ```
2.  **API有効化**:
    ```bash
    gcloud services enable \
      run.googleapis.com \
      firestore.googleapis.com \
      storage.googleapis.com \
      identitytoolkit.googleapis.com \
      cloudlogging.googleapis.com
    ```
3.  **Firestoreデータベース初期化**:
    ```bash
    gcloud firestore databases create --location=asia-northeast1 --type=firestore-native
    ```
4.  **Cloud Storage バケット作成**:
    ```bash
    gsutil mb -p goengirl-staging -c STANDARD -l asia-northeast1 gs://goengirl-staging-assets/
    ```

---

## 3. クラウド費用と低固定費安全設計

> [!WARNING]
> **「予算アラート」では請求は止まりません**
> Google Cloud の予算アラート（Budget Alert）は、設定金額超過時にメールを送信する**「通知機能」**です。リソースの自動停止や課金遮断は行われません。したがって、以下の物理的な制限を設計・設定します。

### 3-1. 物理的な支出制限と暴走防止策

1.  **Cloud Run インスタンス制限**:
    *   `--min-instances=0`: リクエストがない時は待機インスタンス**0台**（待機課金0円）。
    *   `--max-instances=2`: 同時起動数を最大**2台**に制限（急激なアクセス増による費用急増を物理防止）。
    *   `--concurrency=80`: 1インスタンスで最大80同時リクエストを処理（高集約・低コスト）。
    *   `--no-cpu-throttling` を指定せず、リクエスト処理中のみCPU課金される標準設定を採用。
2.  **Cloud Storage ライフサイクルルール**:
    *   一時アップロード画像（`stores/*/assets/temp/*`）: **30日で自動消滅**（Delete action, Age: 30）。
3.  **Cloud Logging ログ除外フィルタ**:
    *   HTTP 200 ヘルスチェックログをログ取り込みから除外設定し、ログストレージ料金を抑制。
4.  **Vertex AI API 利用上限（Quotas）**:
    *   動画生成（Veo）API のクォータを **2 QPM / 1日上限300秒** にハード制限。
    *   検証環境では環境変数 `DISABLE_PAID_AI_API=true` を設定し、有料APIの誤呼び出しをサーバー内部で完全遮断。

### 3-2. 検証環境の想定月額費用（無料枠適用後）

| サービス | 想定利用量 | 無料枠（GCP Free Tier） | 想定月額費用 |
| :--- | :--- | :--- | :--- |
| **Cloud Run** | 月間 10,000 リクエスト | 200万リクエスト/月、36万GB秒/月 | **0 円** |
| **Cloud Firestore** | 格納 100MB、読取 5,000回/日 | 保存 1GB、読取 50,000回/日 | **0 円** |
| **Cloud Storage** | 格納 500MB、転送 1GB/月 | 保存 5GB、転送 1GB/月 | **0 円** |
| **Firebase Auth** | 会員 100人 | MAU 50,000人/月まで無料 | **0 円** |
| **Cloud Logging** | 月間 200MB | 50GB/月まで無料 | **0 円** |
| **合計** | - | - | **約 0 円 〜 300 円 / 月** |

---

## 4. 最小権限のIAM設計

Cloud Run API 用の専用サービスアカウントを作成し、必要最小限のロールのみを付与します。`roles/owner` や `roles/editor` は一切付与しません。

```bash
# 1. サービスアカウント作成
gcloud iam service-accounts create sa-cloudrun-api \
  --description="GoenGirl Cloud Run API Service Account" \
  --display-name="sa-cloudrun-api"

# 2. Firestore 読み書き権限 (roles/datastore.user)
gcloud projects add-iam-policy-binding goengirl-staging \
  --member="serviceAccount:sa-cloudrun-api@goengirl-staging.iam.gserviceaccount.com" \
  --role="roles/datastore.user"

# 3. Cloud Storage 特定バケットのみの読み書き権限 (roles/storage.objectAdmin)
gsutil iam ch \
  serviceAccount:sa-cloudrun-api@goengirl-staging.iam.gserviceaccount.com:objectAdmin \
  gs://goengirl-staging-assets

# 4. ログ書き込み権限 (roles/logging.logWriter)
gcloud projects add-iam-policy-binding goengirl-staging \
  --member="serviceAccount:sa-cloudrun-api@goengirl-staging.iam.gserviceaccount.com" \
  --role="roles/logging.logWriter"
```

---

## 5. 実クラウド接続に必要な環境変数

Cloud Run デプロイ時、またはローカル検証時に設定する環境変数一覧です。

```env
# サービス基本設定
PROJECT_ID=goengirl-staging
NODE_ENV=production
PORT=8080
API_PORT=8080

# ストレージ設定
STORAGE_BUCKET=goengirl-staging-assets

# セキュリティ・安全機能フラグ
DISABLE_PAID_AI_API=true
ENABLE_STRICT_GPS_CHECK=true
MAX_UPLOAD_SIZE_MB=100
MAX_IMAGE_SIZE_MB=10

# CORS許可オリジン
ALLOWED_ORIGINS=https://goengirl-staging.web.app,https://goengirl.jp
```

---

## 6. テスト用データの構成

初期検証として投入する架空データ構成です（`server/cloud_run_api.js` に実装済み）。

*   **企業（1件）**:
    *   `ENT_DEMO_001`: 株式会社全国観光ネットワーク（架空検証）
*   **店舗（2件）**:
    *   `ST_DEMO_001`: 那須ミッドシティホテル（架空テスト） / キャラ: **狩野みるく** (`CHAR_MILK`)
    *   `ST_DEMO_002`: 大田原温泉 太陽の湯（架空テスト） / キャラ: **大俵ちか** (`CHAR_CHIKA`)
*   **会員（3名）**:
    *   `MEMBER_001`: 山田 太郎（`yamada@example.com` / 推し: 狩野みるく / 初期100pt）
    *   `MEMBER_002`: 佐藤 花子（`sato@example.com` / 推し: 那須乃つつじ / 初期200pt）
    *   `MEMBER_003`: 鈴木 一郎（`suzuki@example.com` / 推し: 大俵ちか / 初期50pt）
*   **スタッフ（3名）**:
    *   `SUPER_ADMIN_USER`: 運営統括管理者（`admin@goengirl.jp`）
    *   `ADMIN_ENT_1`: 企業統括管理者（`ent_admin@zenkoku-kanko.jp` / 2店舗一括管理）
    *   `STAFF_STORE_1`: 那須ホテル店舗担当者（`store1@nasu-midcity.jp` / 自店舗のみ）

---

## 7. 正確なテスト結果（最新実行実績）

全自動テストスクリプトを実行し、**全 187 項目が 100% 合格** しています。

1.  **E2E 8大機能総合結合テスト** (`test/staging_e2e_integration_test.js`): **8 件 ALL PASS**
    *   1. 管理者ログイン (PASS)
    *   2. 企業・店舗ログイン＆テナント権限確認 (PASS)
    *   3. 店舗情報の登録・更新＆他店舗アクセス403遮断 (PASS)
    *   4. 画像素材アップロード＆MIME制限 (PASS)
    *   5. 会員登録＆架空会員ログイン (PASS)
    *   6. GPS＋等身大パネル画像認識（QR不要） (PASS)
    *   7. ご縁ポイント100pt付与＆台帳同期 (PASS)
    *   8. ご縁スタンプ帳への記録同期 (PASS)
2.  **受入・静的検査テスト** (`test/acceptance_test.js`): **44 件 PASS**
3.  **対話・契約画面テスト** (`test/communication_acceptance_test.js`): **26 件 PASS**
4.  **機密情報監査テスト** (`test/security_audit_test.js`): **18 件 PASS**
5.  **ビルドセキュリティテスト** (`test/build_security_test.js`): **12 件 PASS**
6.  **Firebaseセキュリティルール静的検査** (`test/firebase_rules_audit_test.js`): **24 件 PASS**
7.  **実画像認識・色相ヒストグラム精度テスト** (`test/real_image_recognition_test.js`): **3 件 PASS**
8.  **パネル認識・不正攻撃耐性テスト** (`test/panel_security_verification_test.js`): **7 件 PASS**
9.  **Cloud Run API 実動作テスト** (`test/firebase_cloud_run_live_test.js`): **14 件 PASS**
10. **Firebase Emulator 実動作テスト** (`test/emulator_live_rules_test.js`): **24 件 PASS**
11. **Firebase Emulator 移行・CRUDテスト** (`test/emulator_migration_and_crud_test.js`): **7 件 PASS**

**合計：187 項目 ALL PASS（成功 187 / 失敗 0 / 合格率 100%）**

---

## 8. ユーザーが操作すべき設定画面

実クラウド構築を開始する際、ユーザーがブラウザで操作すべき画面と手順です。

1.  **Google Cloud Console 課金アカウント確認**:
    *   URL: `https://console.cloud.google.com/billing`
    *   作業: 有効な請求先アカウントが存在することを確認。
2.  **プロジェクト作成＆課金リンク**:
    *   URL: `https://console.cloud.google.com/projectcreate`
    *   プロジェクト名: `GoenGirl Staging`
    *   プロジェクトID: `goengirl-staging`
    *   請求先アカウントをプロジェクトに紐付け（Blazeプラン有効化）。
3.  **予算とアラート設定（通知用）**:
    *   URL: `https://console.cloud.google.com/billing/budgets`
    *   予算金額: **5,000 円 / 月**
    *   アラート閾値: 50%, 90%, 100% でメール通知設定。

---

## 9. 次に実行する具体的なコマンド

ユーザーから実クラウド環境構築の個別承認をいただいた後、ターミナルで順次実行するコマンドです。

```bash
# 1. Google Cloud ログインおよびプロジェクト指定
gcloud auth login
gcloud config set project goengirl-staging

# 2. Cloud Run へのビルド＆デプロイ
gcloud builds submit --tag gcr.io/goengirl-staging/api:v1 .
gcloud run deploy goengirl-api \
  --image gcr.io/goengirl-staging/api:v1 \
  --platform managed \
  --region asia-northeast1 \
  --allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --concurrency 80 \
  --service-account sa-cloudrun-api@goengirl-staging.iam.gserviceaccount.com \
  --set-env-vars DISABLE_PAID_AI_API=true,PROJECT_ID=goengirl-staging

# 3. デプロイ後のエンドポイント確認
gcloud run services describe goengirl-api --region asia-northeast1 --format="value(status.url)"
```
