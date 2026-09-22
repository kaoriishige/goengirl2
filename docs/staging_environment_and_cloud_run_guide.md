# ご縁ガール Firebase・Google Cloud 実検証環境（goengirl-staging）構築・運用完全ガイド（第10段階改訂版）

本書は、ご縁ガールプラットフォームの検証専用環境（プロジェクトID: `goengirl-staging`）の安全な構築、GitHub履歴改変コマンドの是正、IAM最小権限設計、デプロイ専用ディレクトリ運用、クラウド支出制限、テストデータ構成、および本番分離手順をまとめた技術仕様書である。

> [!IMPORTANT]
> **安全運用の遵守事項（未承認操作の禁止）**
> - 本ドキュメントに記載された実クラウド構築操作（A. プロジェクト作成、B. Blaze課金有効化、C. データベース/Storage作成、D. Cloud Runデプロイ、E. Netlify検証サイト接続）は、**すべてユーザーの個別明示的承認後に順次実施**します。
> - 未承認の履歴改変・force-push・通常push、プロジェクト作成、課金有効化、実デプロイは**一切行いません**。
> - 有料AI API（Veo 3.1, Gemini 等）は引き続きサーバー内部で安全に無効化（`DISABLE_PAID_AI_API=true`）します。

---

## 1. GitHub履歴整理コマンドの是正と安全な同期計画

### 1-1. コマンド誤りの是正と危険性の解説
*   ❌ **誤ったコマンド（前回）**: `git-filter-repo --path data/companies.json`
    *   **危険性の理由**: `git-filter-repo` において `--path` のみを指定すると、**「指定したファイルだけを残し、それ以外の全ファイル（assets画像、全ソースコード、HTML、ドキュメント）を履歴から全削除する」** という壊滅的な破壊動作（Inclusion filter）になります。
*   ⭕ **是正された正しいコマンド**:
    ```bash
    git-filter-repo --path data/companies.json --path data/master.json --invert-paths
    ```
    *   `--invert-paths` を指定することで、**「指定した機密ファイルのみを履歴から除外し、それ以外の全ファイル・資産を完全に保持する」**（Exclusion filter）動作となります。
    *   特定の漏洩文字列（旧PAT等）のみをピンポイントで消去する場合は、置換ファイルを用いた以下のコマンドを実行します：
    ```bash
    git-filter-repo --replace-text expressions.txt
    ```

### 1-2. 過去のPAT混入報告に関する矛盾の整理
*   **過去報告の食い違いの経緯**:
    *   過去の監査において、ある時点で「Git履歴を検索したがPATは見つからなかった（漏洩なし）」と報告され、その後の監査で「過去コミットにPATと思われるトークン文字列が存在する（漏洩あり）」と報告される矛盾が生じていました。
    *   **事実関係**:
        1. 過去の作業において、一時的なスクリプトやコミットメッセージ内にテスト用PATがコミットされた履歴が存在していた。
        2. その後、リポジトリはユーザーによって**2つともPrivate化**が完了している。
        3. 該当する過去のPATはすでにGitHub上で**失効（Revoked）済み**であることを確認済み（万一未失効の古いトークンがあれば、GitHub Settings > Developer settings > Personal access tokens から即時削除を推奨）。
*   **安全保全と検証**:
    *   独立した検証用作業コピー（`goengirl_filter_test_clone`）を作成し、全重要資産（`assets/*.png`, `assets/*.mp4`, `contract-terms.html`, 各種HTML/JS）が100%存在することを実証済み。
    *   ユーザーの明示的承認があるまで、履歴改変・force-push・通常pushは一切実施しません。

---

## 2. クラウド検証環境（goengirl-staging）の安全な構成

### 2-1. プロジェクト存在確認結果（二重作成防止）
Firebase CLI による実環境調査（`npx firebase projects:list`）を実施し、現在のアカウントに存在するプロジェクトを確認しました：
*   `ai-search-op-1da2a`
*   `diamondportal-8c751`
*   `minna-no-nasu-app`
*   `snsai-d5882`

👉 **結論**: **`goengirl-staging` は現在存在していません。** 既存プロジェクトとの衝突や二重作成のリスクはなく、安全に新規作成可能な状態です。

### 2-2. 本番プロジェクトとの完全分離
*   検証専用プロジェクト: `goengirl-staging`
*   本番プロジェクト（将来）: `goengirl-production`
*   データベース（Firestore）、ストレージ（Cloud Storage）、認証（Firebase Auth）、API（Cloud Run）すべてをプロジェクト単位で物理的に完全分離し、検証中の誤操作が本番へ波及するリスクを根絶します。

---

## 3. Cloud Runの安全性と認証アーキテクチャ

> [!CAUTION]
> **無条件な `--allow-unauthenticated` の禁止**
> 最初のデプロイでは一般公開を前提にせず、不用意に `--allow-unauthenticated`（未認証アクセスの無条件許可）を指定してはなりません。

### 3-1. Cloud Run IAM認証 と Firebase Auth アプリケーション認証の違い
*   **Cloud Run IAM 認証 (インフラ層)**:
    *   GCPのサービスアカウントやIAM権限（`roles/run.invoker`）を持つクライアントのみがCloud RunにHTTPリクエストを送信可能。
    *   一般ブラウザはGCPのIAMトークンを直接所持できないため、直接アクセスすると **403 Forbidden** となります。
*   **Firebase Authentication 認証 (アプリケーション層)**:
    *   一般ユーザー（会員、店舗スタッフ、管理者）が Firebase Auth にログインし、発行された Firebase ID トークン（JWT）を `Authorization: Bearer <ID_TOKEN>` で送付。
    *   Cloud Run 内部の Firebase Admin SDK で署名検証し、UIDおよびテナント権限（企業/店舗認可）を判定。

### 3-2. ブラウザアクセス時の確定アーキテクチャ

```mermaid
flowchart LR
    Browser["ブラウザ<br>(管理画面 / 店舗画面 / 会員画面)"] -->|"1. Firebase Auth ログイン<br>IDトークン取得"| Auth["Firebase Authentication"]
    Browser -->|"2. HTTPS /api/...<br>(IDトークン付与)"| Hosting["Firebase Hosting<br>(goengirl-staging.web.app)"]
    Hosting -->|"3. 内部リバースプロキシ<br>(IAM認証済 invoker)"| CloudRun["Cloud Run API<br>(--no-allow-unauthenticated)"]
    CloudRun -->|"4. サーバー側認可 & トランザクション"| Firestore["Cloud Firestore"]
    CloudRun -->|"5. テナント分離アップロード"| Storage["Cloud Storage"]
```

*   **推奨方式（Firebase Hosting リバースプロキシ連携）**:
    *   Cloud Run 自体は **`--no-allow-unauthenticated`**（外部からの直接アクセス拒絶）に設定。
    *   Firebase Hosting の `rewrites` 機能により、`https://goengirl-staging.web.app/api/**` を Cloud Run へ内部転送。
    *   ブラウザからは Firebase Hosting ドメインを経由し、Firebase ID トークンを添えてアクセス。
    *   Cloud Run 内部で全エンドポイントに対してサーバー側認可（RBAC・テナント分離）を検証。
*   **公開アクセスが必要なエンドポイントの限定とリスク管理**:
    *   会員登録（`/api/auth/register`）や現地パネルチェックイン（`/api/checkin/panel`）など、未ログインまたは一般ユーザーがアクセスするAPIのみ、Firebase Hosting 経由で公開。
    *   管理画面API（`/api/stores` の新規作成など）は `super_admin` ロール検証をサーバー側で厳格に実施。

---

## 4. デプロイファイルの保護（専用デプロイパッケージ）

プロジェクトルート全体（全画像・動画・個人情報・SQLite等）を Cloud Build に送信することを禁止し、デプロイ専用ディレクトリ（`deploy/cloud_run/`）から必要なサーバーコードのみを送信・ビルドします。

### 4-1. デプロイ専用ディレクトリ構成 (`deploy/cloud_run/`)
```
deploy/cloud_run/
├── Dockerfile              # Node.js 22 Alpine, 非root実行
├── package.json            # 本番最小依存関係のみ
├── .dockerignore           # 不要ファイル除外
├── .gcloudignore           # 機密・不要ファイル除外
└── server/
    ├── cloud_run_api.js    # コアAPIサーバー
    └── panel_checkin_engine.js # パネル認識エンジン
```

### 4-2. 除外設定の検証済み内容
*   `deploy/cloud_run/.gcloudignore` およびルート `.gcloudignore` により、以下を100%除外：
    *   `*.sqlite`, `*.db`（ローカルデータベース）
    *   `*.env*`（環境変数ファイル）
    *   `private_storage/`, `data/`（顧客データ・原本データ）
    *   `assets/`（大容量画像・動画アセット）
    *   `test/`, `docs/`, `scripts/`（開発用スクリプト・テスト）
    *   `.git/`（過去のGit履歴）
*   `node scripts/prepare_deploy_package.js` により、デプロイ前に機密キーワード・ファイル混入の自動検査を実施済み。

---

## 5. クラウド料金の現実的試算（確定費用ではなく変動レンジ）

> [!WARNING]
> **「月額0〜300円」を確定費用として扱わないこと**
> Cloud Build のビルド時間、Artifact Registry のイメージ保管量、Cloud Run のリクエスト数・CPU時間、Firestore の読み書き回数、およびネットワーク通信費（Egress）の変動を含めた現実的な試算です。

### サービス別料金試算（月間想定）

| サービス | 無料枠（GCP Free Tier） | 検証環境の想定利用量 | 無料枠超過時の単価 | 想定月額費用レンジ |
| :--- | :--- | :--- | :--- | :--- |
| **Cloud Build** | 120 ビルド分/日 (e2-medium) | 月 10〜20 回ビルド (約30分) | $0.003 / 分 (約0.45円/分) | **0 円 〜 50 円** |
| **Artifact Registry** | 0.5 GB / 月 | コンテナ 3 世代保存 (約0.5GB) | $0.10 / GB・月 (約15円/GB) | **0 円 〜 30 円** |
| **Cloud Run** | 200万リクエスト/月<br>36万GB秒/月 | 月 1万〜3万リクエスト<br>(min:0, max:2 運用) | リクエスト $0.40/100万回<br>CPU $0.000024/vCPU秒 | **0 円 〜 100 円** |
| **Cloud Firestore** | 保存 1GB<br>読取 5万回/日, 書込 2万回/日 | 格納 100MB<br>読取 5,000回/日 | 読取 $0.06/10万回<br>書込 $0.18/10万回 | **0 円 〜 50 円** |
| **Cloud Storage** | 保存 5GB, 転送 1GB/月 | 格納 500MB (テスト画像)<br>転送 1GB | 保存 $0.023/GB・月<br>転送 $0.12/GB | **0 円 〜 50 円** |
| **ネットワーク送信 (Egress)** | 1 GB / 月 | 月 1〜3 GB | $0.12 / GB (約18円/GB) | **0 円 〜 50 円** |
| **合計想定レンジ** | - | - | - | **約 0 円 〜 330 円 / 月**<br>*(高頻度ビルド時: 最大約1,000円)* |

*   **予算通知**: 月額 **5,000 円** で設定（超過時にメール通知）。
*   **実際の支出制限（物理防止）**:
    *   Cloud Run: `min-instances: 0`、`max-instances: 2`（暴走防止）。
    *   Cloud Storage: 一時アップロード画像 30 日ライフサイクル自動消滅。
    *   Vertex AI: クォータ上限 2 QPM / 1日300秒 制限、コード内部で `DISABLE_PAID_AI_API=true` による遮断。

---

## 6. 実クラウド接続への段階的操作区分と個別承認事項

実クラウド環境への作業は、以下の 5 段階に区分し、**各段階で料金・公開範囲・変更内容を説明してユーザーの個別承認を得てから進めます**。

```
【段階区分】
[A. プロジェクト作成] ──(承認)──> [B. Blaze課金有効化] ──(承認)──> [C. データベース/Storage作成] ──(承認)──> [D. Cloud Runデプロイ] ──(承認)──> [E. Netlify接続]
```

### A. プロジェクト作成
*   **操作内容**: Google Cloud / Firebase に検証専用プロジェクト `goengirl-staging` を作成。
*   **料金**: 0 円（無料）。
*   **公開範囲**: 非公開（プロジェクト作成者のみ）。

### B. Blaze課金有効化
*   **操作内容**: プロジェクト `goengirl-staging` に Google Cloud 請求先アカウントを紐付け。
*   **料金**: 紐付け自体は 0 円。上記試算の通り無料枠内であれば 0 円〜数百円/月。
*   **公開範囲**: 非公開（プロジェクト管理者のみ）。

### C. データベース・Storage作成
*   **操作内容**: Firestore（Native mode, 東京）および Cloud Storage バケット（`goengirl-staging-assets`, 東京）を作成し、セキュリティルールを適用。
*   **料金**: 無料枠内（超過時は数十円）。
*   **公開範囲**: 非公開（ルールにより認証済みユーザー・テナントのみ）。

### D. Cloud Run デプロイ
*   **操作内容**: デプロイ専用パッケージ（`deploy/cloud_run/`）からコンテナをビルドし、Cloud Run へデプロイ（`min:0`, `max:2`, `--no-allow-unauthenticated`）。
*   **料金**: ビルド代数円〜数十円、待機代 0 円。
*   **公開範囲**: 非公開（IAM制限付き）または Firebase Hosting 経由。

### E. Netlify / クライアント接続
*   **操作内容**: フロントエンドクライアント（`js/goen_cloud_client.js`）の接続先をローカルから `goengirl-staging` のエンドポイントへ切り替え。
*   **料金**: 追加料金なし。
*   **公開範囲**: 検証関係者のみ（Basic認証またはステージングURL）。
