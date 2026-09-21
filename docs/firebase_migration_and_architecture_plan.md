# ご縁ガール Firebase検証環境アーキテクチャ設計書およびデータ移行計画

## 1. 概要と基本方針
本ドキュメントは、「ご縁ガール」プラットフォームにおける Firebase 検証環境の構築、サービス構成、Firestore データ設計、Authentication 権限設計、データ移行計画、および費用管理について定義した基本設計書です。

### 最重要方針
- **実クラウドへのデプロイ・課金発生操作は人間による承認前には行わない**。
- **既存データ、キャラクター画像、動画、画面、契約ページを完全に保持する**。
- **Cloud Run のローカルディスクにデータを永続化させず、Firestore / Cloud Storage を信頼できる単一の情報源 (Single Source of Truth) とする**。

---

## 2. システム全体アーキテクチャ

```text
[ ユーザー層 ]
  │
  ├── 一般旅行者・巡礼ファン (スマートフォンWeb)
  ├── 提携企業・店舗担当者 (PC / スマホWeb)
  └── 運営本部・プロデューサー (PC Web)
  │
  ▼
[ フロントエンド: Netlify (静的ホスティング) ]
  ・公開領域: dist/ (サニタイズ済み静的アセットのみ)
  ・カスタムドメイン / SSL / CDN配信
  │
  ├── 直接認証・リアルタイムデータ取得 ───────────────┐
  │                                                  │
  ▼                                                  ▼
[ Firebase Authentication ]                 [ Cloud Firestore ]
  ・Custom Claims によるロール管理             ・マルチテナント分離 (firestore.rules)
  ・Email / パスワード / 各種ソーシャル認証      ・公開/非公開データのコレクション物理分離
  │                                                  │
  │ (ID Token)                                       │
  ▼                                                  ▼
[ バックエンド: Cloud Run (サーバーレスコンテナ) ] ───┘
  ・特権API (システム設定、機密契約管理、一括処理)
  ・外部連携アダプター (Amazon SES / LINE Messaging API / Stripe)
  ・動画制作ジョブ連携 (Cloud Run Jobs / Gemini API / Veo API)
  │
  ▼
[ ストレージ: Cloud Storage for Firebase ]
  ・店舗提供素材 (stores/{storeId}/assets/)
  ・納品動画パッケージ (stores/{storeId}/deliveries/)
  ・公式キャラクター高解像度アセット (characters/)
```

---

## 3. Firebase Authentication 権限設計 (RBAC)

Firebase Authentication の **Custom Claims**（カスタムクレーム）を用いて、トークン内にロールおよび所属店舗IDを埋め込み、Firestore/Storage セキュリティルールおよび Cloud Run 側で統一的に認可判定を行います。

| ロール (`role`) | 権限範囲 (`claims`) | 主な操作対象 |
| :--- | :--- | :--- |
| **`super_admin`** | `{ role: 'super_admin' }` | システム全権、全店舗・全施設・監査ログの閲覧/変更、システム設定 |
| **`producer`** | `{ role: 'producer' }` | 動画プロジェクト管理、施設許諾管理、連絡タスク作成、素材確認 |
| **`store_owner`** | `{ role: 'store_owner', store_id: 'C001' }` | 自店舗のプロファイル閲覧、自店舗動画枠の確認・選定・SNS投稿報告、自店舗素材UP |
| **`member`** | `{ role: 'member', member_id: 'MEM_...' }` | 会員プロファイル、GPSチェックイン、ポイント履歴、広場投稿 |

---

## 4. Cloud Firestore データ構造設計

### 4.1 コレクション構成一覧

1. **`stores` コレクション**（店舗マスター）
   - パス: `/stores/{storeId}` (例: `/stores/C001`)
   - 公開メタ情報: `name`, `industry`, `address`, `lat`, `lng`, `characterId`, `status`
   - **非公開サブコレクション**: `/stores/{storeId}/private/contract`
     - 担当者個人名、電話番号、メールアドレス、契約プラン、請求金額、更新日
     - アクセス制限: `super_admin` および Cloud Run のみ（店舗自身や一般ユーザーからは不可視）

2. **`characters` / `costumes` コレクション**（キャラクター・衣装マスター）
   - パス: `/characters/{characterId}`, `/costumes/{costumeId}`
   - 閲覧: 全認証ユーザー / 更新: `super_admin`

3. **`character_bindings` コレクション**（店舗×キャラ×専用衣装 固定テーブル）
   - パス: `/character_bindings/{bindingId}` (例: `/character_bindings/BIND_C001`)
   - 項目: `store_id`, `character_id`, `costume_id`, `is_exclusive`
   - 閲覧: 認証ユーザー / 更新: `super_admin`（店舗による改ざんを完全防止）

4. **`spots_public` / `spots_private` コレクション**（紹介先施設マスター）
   - `/spots_public/{spotId}`: 施設名、所在地、体験内容、許諾ステータス（共通公開）
   - `/spots_private/{spotId}`: 担当者名、連絡先電話・メール、社内メモ（管理者専用）

5. **`video_projects` コレクション**（月間動画枠）
   - パス: `/video_projects/{projectId}`
   - 項目: `store_id`, `month`, `slot_index`, `status`, `sns_posted`, `sns_post_url`
   - アクセス制限: 自店舗 (`isStoreOwner`) のみ閲覧可、SNS投稿報告フィールドのみ更新可

6. **`audit_logs` コレクション**（改ざん防止監査ログ）
   - パス: `/audit_logs/{logId}`
   - 追記専用 (`allow create: if isAuthenticated()`)、更新・削除は全ユーザー拒絶

---

## 5. データ移行計画 (SQLite / JSON → Cloud Firestore)

### 5.1 移行対象データとマッピング
- `data/backup_original/companies.backup.json` → `stores/{storeId}` (公開部) および `stores/{storeId}/private/contract` (非公開部)
- `data/backup_original/master.backup.json` (facilities) → `spots_public/{spotId}` および `spots_private/{spotId}`
- `server/private_storage/goen_network.sqlite` (character_bindings) → `character_bindings/{bindingId}`

### 5.2 移行手順フロー
1. **バックアップ確認**: 移行直前にローカルSQLiteおよびJSONのハッシュ値を記録・スナップショット作成。
2. **ドライラン（検証実行）**: Firestore Emulator 環境で移行スクリプトを実行し、全件整合性チェック。
3. **店舗ID・キャラクターIDの完全維持**: `C001`, `CHAR_MILK` 等のキーをそのままドキュメントIDとして使用し、関連IDの断絶を防止。
4. **移行後検証**: ドキュメント件数、必須フィールド欠損、非公開情報の隔離状態を自動テスト。
5. **ロールバック手順**: 移行でエラーが発生した場合は、書き込みバッチを破棄（コミット中止）し、元のローカルデータに復帰。

---

## 6. 費用管理・課金条件および本番保護設計 (2026年基準)

### 6.1 クラウド料金体系とBlazeプランの前提
Firebase および Google Cloud において、**Cloud Storage for Firebase の利用には Blaze プラン（従量課金）の登録が必須**となります（新規プロジェクトでは無料の Spark プラン単独ではデフォルトバケットの作成・運用が不可）。
ただし、Blaze プラン登録後であっても、各サービスごとに設定された「無料使用枠（No-cost usage limits）」が適用されます。

| サービス | 無料使用枠 (毎月/毎日) | 無料枠超過時の従量課金 (目安) | 費用発生リスクと対策 |
| :--- | :--- | :--- | :--- |
| **Cloud Storage**<br>(Blaze必須) | ・保存容量: **5 GB**<br>・ダウンロード: **1 GB / 日**<br>・アップロード: **20,000回 / 日** | ・保存: 約 $0.026 / GB / 月<br>・転送: 約 $0.12 / GB<br>・書込: 約 $0.05 / 1万回 | 動画ファイルは容量が大きいため、店舗素材のアップロード容量制限 (100MB) と画像最適化をルールで徹底。 |
| **Cloud Firestore** | ・読み取り: **50,000回 / 日**<br>・書き込み: **20,000回 / 日**<br>・削除: **20,000回 / 日**<br>・保存データ: **1 GB** | ・読み取り: 約 $0.036 / 10万回<br>・書き込み: 約 $0.108 / 10万回<br>・保存: 約 $0.108 / GB / 月 | クエリ最適化、ドキュメントのインデックス設計、キャッシュ利用により無駄な読み取りを抑制。 |
| **Cloud Run** | ・リクエスト: **200万回 / 月**<br>・CPU: **180,000 vCPU秒 / 月**<br>・メモリ: **360,000 GiB秒 / 月** | ・リクエスト: $0.40 / 100万回<br>・CPU: $0.000024 / vCPU秒<br>・メモリ: $0.0000025 / GiB秒 | 最大インスタンス数 (`--max-instances=2`) のハードリミットを設定し、予期せぬ無限スケールを物理的に防止。 |
| **Firebase Auth** | ・メール/パスワード認証: **無料・無制限**<br>・電話認証: 10,000件 / 月 | ・電話認証: 約 $0.01 / 件 | 会員・店舗認証は主にEmail/Passwordおよびソーシャル認証を採用し、従量課金を回避。 |
| **外部有料API**<br>(Gemini / Veo / SES) | ・無料枠なし（または極小） | ・Gemini/Veo: トークン/秒単位従量課金<br>・SES: $0.10 / 1,000通 | **承認のない実接続は完全停止**。Sandboxモックでのみ運用。 |

### 6.2 予算アラートに関する重要警告
> [!WARNING]
> **予算アラート (Google Cloud Budget Alerts) は「通知」を行うのみであり、自動的な課金停止やサービスの停止を保証しません。**
> リクエスト急増や意図しないバグが発生した場合、設定した予算額（例: 1,000円）を超過してもアラートメールが送信されるだけで、リソースは稼働し続け課金が進行します。

#### 【具体的な保護対策】
1. **Cloud Run の最大インスタンス数制限**: `--max-instances=2`（開発環境は 1）に固定し、異常リクエスト時の自動並列課金を防止。
2. **Cloud Storage 容量・MIMEガード**: `storage.rules` で 100MB 制限および `image/*`, `video/*` 以外のファイル拒絶をルールで厳格化。
3. **Firestore 読み取り抑制**: リスナーの適切な購読解除と、`limit(20)` 等のページネーション強制。
4. **段階的予算アラート設定**: 1,000円 (50%)、2,000円 (100%)、5,000円 (250%) にアラートを設定し、異常検知時の早期人手対応手順を確立。

### 6.3 サービスアカウントと最小権限 (IAM)
- **Cloud Run 実行用 SA**:
  - `roles/datastore.user` (Firestore のデータ読み書き)
  - `roles/storage.objectAdmin` (Storage バケットの読み書き)
  - `roles/secretmanager.secretAccessor` (本番秘密鍵のみ閲覧)
  - ※ `roles/owner` や `roles/editor` などの広範な特権は付与しない。
