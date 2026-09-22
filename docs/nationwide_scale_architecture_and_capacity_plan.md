# ご縁ガール 全国展開システム設計書・キャパシティ計画書
## 参加企業1,000件 / 会員100万人 / 月4,000本動画制作 対応アーキテクチャ

- **文書バージョン**: 1.0.0
- **作成日**: 2026年9月22日
- **対象規模**: 参加企業・店舗 1,000件、登録会員 100万人、動画制作 月4,000本、全国47都道府県展開
- **ステータス**: 設計完了・実装準備（本番クラウド未デプロイ・課金未発生）

---

## 1. 全国展開システム構成図

本システムは、全国47都道府県の100万会員からの位置情報・動画視聴アクセスと、1,000店舗・月4,000本の動画制作キューを安定処理するため、完全サーバーレス・非同期イベント駆動型アーキテクチャを採用します。

```mermaid
flowchart TB
    subgraph Clients["クライアント層 (マルチプラットフォーム)"]
        MemberApp["一般会員 Web / PWA (100万人)<br/>・GPSチェックイン<br/>・ポイント交換<br/>・ショート動画視聴"]
        StorePortal["企業・店舗管理画面 (1,000件)<br/>・複数店舗切替<br/>・素材アップロード<br/>・動画承認 / SNS報告"]
        AdminStudio["運営・制作スタジオ<br/>・動画生成パイプライン監視<br/>・全国キャンペーン配信<br/>・監査ログ照会"]
    end

    subgraph EdgeCDN["エッジ & 認証層"]
        CloudCDN["Cloud CDN / Firebase Hosting<br/>・静的アセット配信<br/>・キャラ画像 / 動画サムネイル キャッシュ"]
        CloudArmor["Cloud Armor (WAF & DDoS防護)<br/>・レート制限 / ジオフェンシング"]
        FirebaseAuth["Firebase Authentication<br/>・Custom Claims (RBAC)<br/>・100万会員IDトークン発行"]
    end

    subgraph Compute["コンピュート & API層 (Cloud Run)"]
        APIGateway["Cloud Run: コアAPIサーバー<br/>・認証 / 認可ゲートウェイ<br/>・GPS距離判定 & ポイント付与<br/>・オートスケール: 最小0〜最大50"]
        WorkerService["Cloud Run: 動画レンダリングワーカー<br/>・FFmpeg / Remotion コンテナ<br/>・GPU/CPU並列レンダリング<br/>・バッチ制御: 同時実行数制限"]
    end

    subgraph AsyncQueue["非同期メッセージング & キュー"]
        CloudTasks["Cloud Tasks (流量制御・遅延実行)<br/>・GPS重複検証キュー<br/>・LINE / メール通知キュー (外部レート保護)"]
        PubSub["Cloud Pub/Sub (イベント駆動)<br/>・動画生成トリガー<br/>・監査ログ・アナリティクス集約"]
    end

    subgraph StorageData["データ & ストレージ層"]
        Firestore["Cloud Firestore (分散NoSQL)<br/>・複数店舗 / 会員データ<br/>・分散カウンタ (ホットスポット防止)<br/>・監査ログ (追記専用)"]
        CloudStorageHot["Cloud Storage (Hot Tier)<br/>・入稿素材 / 納品完成動画<br/>・署名付きURL配信"]
        CloudStorageCold["Cloud Storage (Coldline / Archive)<br/>・過去納品動画原本 / ログ長期保管"]
    end

    subgraph External["外部連携サービス (Sandbox/本番)"]
        GeminiAPI["Vertex AI (Gemini 1.5 Pro/Flash)<br/>・店舗PR原稿 / ナレーション自動生成"]
        TTS["Cloud Text-to-Speech<br/>・多言語 / 方言キャラクター音声合成"]
        MessagingGW["通知ゲートウェイ<br/>・LINE Messaging API<br/>・Amazon SES / SendGrid (メール)"]
    end

    %% リクエストフロー
    MemberApp --> CloudArmor --> CloudCDN --> APIGateway
    StorePortal --> CloudArmor --> APIGateway
    AdminStudio --> APIGateway

    MemberApp -.-> FirebaseAuth
    StorePortal -.-> FirebaseAuth
    AdminStudio -.-> FirebaseAuth

    APIGateway --> Firestore
    APIGateway --> CloudTasks
    APIGateway --> PubSub
    APIGateway --> CloudStorageHot

    PubSub --> WorkerService
    WorkerService --> GeminiAPI
    WorkerService --> TTS
    WorkerService --> CloudStorageHot
    WorkerService --> Firestore

    CloudTasks --> MessagingGW
    CloudStorageHot --> CloudStorageCold
```

---

## 2. 会員100万人のFirestoreデータ設計

100万人規模の会員が全国から同時アクセスする環境下では、Firestoreの「単一ドキュメント1秒間1書き込み制限（ホットスポット問題）」および「大量コレクションのクエリ走査コスト」を徹底的に回避するデータモデリングが必須です。

### 2.1 コレクション構造とシャーディング設計

```
/enterprises/{enterpriseId}                     // 企業エンティティ（契約・請求親）
    /stores/{storeId}                           // 店舗エンティティ（子店舗）
        /staff_members/{staffUid}               // 店舗別スタッフ権限
        /checkin_rules/{ruleId}                 // 店舗別GPS有効半径・付与ポイント

/users/{userId}                                 // 会員基本情報 (100万件)
    /private/{userId}                           // 非公開プロファイル (電話、生年月日等)
    /point_transactions/{txId}                  // ポイント履歴 (日次・月次サブコレクション)
    /checkin_history/{historyId}                // チェックイン履歴

/spots/{spotId}                                 // 全国47都道府県スポットマスター
    /geohashes/{geohash6}                       // 空間インデックス用インデックス

/daily_stats/{date_storeId}                     // 日次店舗集約（分散カウンタによる更新）
    /shards/{shardId}                           // 0〜9の10分割シャード

/video_projects/{projectId}                     // 動画制作プロジェクト (月4,000本)
    /assets/{assetId}                           // 素材・ナレーション・進捗

/audit_logs/{logId}                             // 追記専用監査ログ (TTL 365日)
```

### 2.2 ホットスポット回避策（分散カウンタ）
1つの人気店舗に数百人の会員が同時にチェックインした場合、店舗ドキュメントの「来訪者数」「チェックイン総数」を直接インクリメントすると競合エラー（Contention）が発生します。
- **解決策**: 店舗ごとの集計には `10個のシャードドキュメント`（`/daily_stats/{id}/shards/{0..9}`）を用意し、ランダムなシャードに `FieldValue.increment(1)` を実行。集計表示時は10個のシャードの合計を読み取ることで、秒間100件以上の同時書き込みを吸収します。

### 2.3 インデックス戦略とクエリ最適化
- **複合インデックスの最小化**: 書き込みコストを抑制するため、全国検索は `prefecture` (県) + `category` (業種) の複合インデックスに限定。
- **ポイント残高キャッシュ**: ポイント取引履歴を毎回フルスキャンせず、`users/{userId}` ドキュメント内に非正規化された `current_points` を保持し、Firestoreトランザクション内でのみ整合性を担保して増減。

---

## 3. 1企業複数店舗に対応した管理権限設計（RBAC）

「1社が5店舗〜20店舗を全国展開するチェーン店」に対応するため、マルチテナント階層構造を設計します。

### 3.1 階層構造モデル

```
[企業 (Enterprise)] ── 契約・請求主（本社・統括本部）
      │
      ├── [本部管理者 (Enterprise Owner / Admin)] : 全傘下店舗の閲覧・動画一括承認・予算管理
      │
      ├── [店舗A (Store A)] ── [店舗責任者 (Store Manager)] / [スタッフ (Staff)]
      └── [店舗B (Store B)] ── [店舗責任者 (Store Manager)] / [スタッフ (Staff)]
```

### 3.2 Firebase Auth Custom Claims 設計
Firebase Auth トークン内にテナント・ロール情報を埋め込み、FirestoreルールおよびCloud Run APIでO(1)の判定を行います。

```json
{
  "https://goengirl.jp/roles": {
    "role": "enterprise_admin",
    "enterprise_id": "ENT_TOKYO_001",
    "accessible_stores": ["ST_001", "ST_002", "ST_005"],
    "permissions": ["video:approve", "video:upload", "analytics:read", "billing:read"]
  }
}
```

- **スーパー管理者 (`super_admin`)**: 全社・全店舗・全動画の統括権限。
- **制作スタジオ (`producer`, `creator`)**: 割り当てられた動画制作タスクの素材取得・プレビューアップロード権限。
- **企業本部管理者 (`enterprise_admin`)**: 自社傘下の全店舗データ・請求・動画納品の一括承認権限。
- **店舗担当者 (`store_owner`)**: 当該店舗の素材入稿、SNS投稿報告、店舗別チェックインログ閲覧権限。
- **一般会員 (`member`)**: 自プロファイル読み書き、自チェックイン・ポイント履歴の閲覧権限。

---

## 4. GPSチェックインとポイント二重付与防止設計

全国展開に伴い多発が懸念される「位置情報偽装（GPSスプーフィング）」および「通信再送・連打によるポイント二重取得」を防止します。

### 4.1 GPSチェックイン・二重付与防止シーケンス

```mermaid
sequenceDiagram
    autonumber
    actor User as 会員スマホ (PWA)
    participant API as Cloud Run (API Gateway)
    participant Tasks as Cloud Tasks (重複排除)
    participant FS as Firestore (トランザクション)

    User->>User: W3C Geolocation API取得 (経緯度・精度accuracy・タイムスタンプ)
    User->>API: POST /api/checkin (店舗ID, 経緯度, クライアント時刻, 冪等キー)
    
    Note over API: 1. トークン認証 & レートリミット検証
    Note over API: 2. 測地線距離計算 (Hubenyの公式 / Vincenty)
    alt 距離 > 店舗許容半径 (50m) または accuracy > 100m
        API-->>User: 400 Bad Request (店舗の近くで再度お試しください)
    else 距離 <= 50m
        API->>FS: トランザクション開始
        Note over FS: 3. `daily_checkins/{userId}_{storeId}_{YYYYMMDD}` の存在確認
        alt 本日既に同一店舗でチェックイン済み
            FS-->>API: 競合拒否 (ALREADY_CHECKED_IN)
            API-->>User: 409 Conflict (本日はすでにチェックイン済みです)
        else 未チェックイン
            FS->>FS: レコード作成 (一意ドキュメントIDによる排他ロック)
            FS->>FS: `users/{userId}` の points 加算
            FS->>FS: `daily_stats/{date_storeId}/shards` 分散インクリメント
            FS-->>API: コミット成功
            API-->>User: 200 OK (ポイント付与完了 / 付与後残高)
        end
    end
```

### 4.2 二重付与防止の技術的キーポイント
1. **一意ドキュメントIDによる排他制御**:
   - チェックインドキュメントのIDを `${userId}_${storeId}_${YYYYMMDD}` の決定論的ハッシュ形式で採番。
   - Firestoreトランザクション内で `get()` して存在しない場合のみ `set()` を行うことで、同時リクエスト（連打）が発生しても、データベースレベルで1件のみが成功し、他方は即座に重複遮断されます。
2. **位置情報偽装対策**:
   - `navigator.geolocation` の `coords.accuracy` が100メートルを超える粗い精度は拒否。
   - 前回チェックイン地点からの物理的移動速度（直前チェックインからの経過時間と距離）を検証し、新幹線・航空機を上回る移動速度（例: 時速300km以上）が検知された場合は不正チェックインとしてフラグ付け・一時保留。

---

## 5. 月4,000本のAI動画制作・納品基盤設計

全国1,000店舗に対し、1店舗あたり月平均4本のショート動画（TikTok, Instagram Reels, YouTube Shorts用縦型動画）を安定制作・納品する自動化パイプラインです。

### 5.1 月4,000本制作パイプライン

```mermaid
flowchart LR
    subgraph Intake["1. 素材入稿 & 発行"]
        Store["店舗ポータル"] -->|写真/要望入稿| API["Cloud Run API"]
        API -->|元素材保存| GCS_Raw["Cloud Storage (Raw)"]
        API -->|タスク発行| Tasks["Cloud Tasks"]
    end

    subgraph Generation["2. AI動画生成 (非同期バッチ)"]
        Tasks -->|流量制限ディスパッチ| GenWorker["Cloud Run (Worker)"]
        GenWorker -->|PR文章生成| Gemini["Vertex AI (Gemini Flash)"]
        GenWorker -->|ナレーション音声合成| TTS["Cloud Text-to-Speech"]
        GenWorker -->|Remotion / FFmpeg| Render["動画レンダリングエンジン"]
        Render -->|完成動画出力| GCS_Video["Cloud Storage (Delivery)"]
    end

    subgraph ReviewDelivery["3. プレビュー・納品・承認"]
        GCS_Video -->|プレビュー通知| StoreReview["店舗・企業承認画面"]
        StoreReview -->|承認| Published["納品完了 (配信可能)"]
        StoreReview -->|修正依頼| Rework["差し戻しキュー"]
    end
```

### 5.2 処理能力計算（スループット目標）
- **月間制作数**: 4,000本
- **稼働日**: 月20日稼働換算 ＝ **日あたり 200本**
- **1日のコア稼働時間**: 10時間 ＝ **時あたり 20本（約3分に1本）**
- **レンダリング時間目安**: 15秒〜30秒の縦型フルHD動画 ＝ コンテナ1台で約60〜90秒
- **必要並列コンテナ数**: Cloud Run Worker の同時実行数（Concurrency）を 2〜4 コンテナ確保すれば、待ち時間なく余裕をもって日次200本を処理可能。突発的なキャンペーン時（日500本）でも最大10コンテナへのオートスケールで即座に対応可能。

### 5.3 納品・ライフサイクル管理
- **完成動画の配信**: Cloud Storage から署名付きURL（有効期限7日間）を発行し、店舗担当者がダウンロードまたはSNS連携API経由で投稿。
- **ストレージ階層化（ライフサイクルルール）**:
  - 生成後30日間: Standard ストレージ（高頻度アクセス）
  - 31日〜90日: Nearline ストレージ（月額半額）
  - 91日以降: Coldline / Archive ストレージへ自動移行（保管コスト90%削減）

---

## 6. 通常時、週末、全国キャンペーン時の負荷シナリオ

| 指標 | 通常時 (平日) | 週末・休日 (ピーク時) | 全国大型キャンペーン時 |
| :--- | :--- | :--- | :--- |
| **アクティブ会員数/日** | 50,000 人 | 150,000 人 | **400,000 人** |
| **チェックイン総数/日** | 10,000 回 | 50,000 回 | **200,000 回** |
| **ピークQPS (秒間リクエスト)** | 30 QPS | 150 QPS | **600 QPS** |
| **Firestore 読み取り/日** | 500,000 回 | 2,000,000 回 | **8,000,000 回** |
| **Firestore 書き込み/日** | 50,000 回 | 250,000 回 | **1,000,000 回** |
| **Cloud Run インスタンス数** | 2 〜 4 台 | 6 〜 12 台 | **25 〜 40 台 (上限50)** |
| **動画生成キュー処理** | 150 本/日 | 250 本/日 | **600 本/日** |

### 対策・安全限界（ブレーカー機構）
1. **Cloud Run の最大インスタンス制限**: 予期せぬ過大リクエスト（DDoS攻撃やBot）による無限課金を防ぐため、Cloud Run の `--max-instances=50` をハードリミットとして設定。
2. **Cloud Armor によるレート制限**: 単一IPアドレスからの秒間リクエスト上限を 20 req/sec に制限し、位置情報連打スクリプトをエッジで即座に遮断（HTTP 429）。
3. **Cloud CDN による静的配信オフロード**: 会員画面のUI、CSS、JS、およびキャラクター画像は Cloud CDN でキャッシュヒット率 95% 以上を維持し、Cloud Run / Firestore へのリクエスト到達を激減。

---

## 7. 参加店舗数ごとの月額運営費試算（100件 / 500件 / 1,000件）

※Firebase Blazeプラン、Google Cloud 2026年標準料金（ドル円レート: 150円換算）に基づく試算。

| 費用項目 | 店舗 100件 (動画400本) | 店舗 500件 (動画2,000本) | 店舗 1,000件 (動画4,000本) |
| :--- | :--- | :--- | :--- |
| **Cloud Run (APIサーバー)** | 4,500 円 (2 inst) | 12,000 円 (4 inst) | 24,000 円 (8 inst) |
| **Cloud Run (動画レンダリング)** | 6,000 円 (CPU/メモリ) | 30,000 円 | 60,000 円 |
| **Vertex AI (Gemini原稿生成)** | 600 円 | 3,000 円 | 6,000 円 |
| **Cloud Text-to-Speech** | 1,200 円 | 6,000 円 | 12,000 円 |
| **Cloud Storage (保管・転送)** | 3,500 円 (約1TB) | 17,500 円 (約5TB) | 35,000 円 (約10TB) |
| **Cloud CDN / ネットワーク送信** | 2,000 円 | 8,000 円 | 15,000 円 |
| **ドメイン・DNS・SSL管理費** | 1,500 円 | 1,500 円 | 1,500 円 |
| **月額インフラ費用 合計** | **約 19,300 円** | **約 78,000 円** | **約 153,500 円** |
| **店舗1件あたりの月額原価** | **約 193 円 / 店** | **約 156 円 / 店** | **約 153.5 円 / 店** |

---

## 8. 会員規模ごとの月額運営費試算（1万人 / 10万人 / 100万人）

| 費用項目 | 会員 1万人 | 会員 10万人 | 会員 100万人 |
| :--- | :--- | :--- | :--- |
| **Firebase Auth (月間MAU)** | 無料 (5万MAU以内) | 16,500 円 (超過5万分) | 156,000 円 (超過95万分) |
| **Firestore (Read / Write)** | 無料枠内 〜 1,500 円 | 18,000 円 | 125,000 円 |
| **Cloud Run (会員API通信)** | 3,000 円 | 15,000 円 | 75,000 円 |
| **Cloud CDN / 帯域転送量** | 2,500 円 | 22,000 円 | 180,000 円 |
| **Cloud Tasks / PubSub** | 無料枠内 | 1,500 円 | 8,000 円 |
| **月額会員インフラ費用 合計** | **約 7,000 円** | **約 73,000 円** | **約 544,000 円** |
| **会員1人あたりの月額原価** | **約 0.7 円 / 人** | **約 0.73 円 / 人** | **約 0.54 円 / 人** |

> [!NOTE]
> 1,000店舗・100万会員のフルスケール時における合計月額インフラ原価は **約 697,500 円/月（約70万円）** と試算されます。
> 1店舗あたり月額会費やタイアップ広告収入モデルを適用する場合、店舗あたり原価率は極めて健全な水準に収まります。

---

## 9. 既存システムからの段階的移行計画（フェーズ0〜4）

既存の画面・契約データ・キャラクターアセットを完全無停止（ゼロダウンタイム）で移行するためのロードマップです。

```mermaid
gantt
    title 全国展開 段階的移行スケジュール
    dateFormat  YYYY-MM-DD
    section フェーズ0: セキュリティ基盤
    GitHub完全Private化 & 漏洩トークン破棄        :done, p0_1, 2026-09-22, 2d
    ローカルデータ暗号化保管 & Git履歴パージ合意   :active, p0_2, after p0_1, 2d
    section フェーズ1: Firebase検証環境
    Blazeプラン契約 & 予算アラート設定            :p1_1, after p0_2, 2d
    Emulatorルール本番適用 (Firestore/Storage)   :p1_2, after p1_1, 3d
    Cloud Run 検証用コンテナビルド               :p1_3, after p1_2, 3d
    section フェーズ2: デュアル書き込み移行
    既存データ (SQLite/Vault) のFirestore移行     :p2_1, after p1_3, 4d
    APIデュアルライト (整合性検証)               :p2_2, after p2_1, 5d
    section フェーズ3: 段階的店舗ロールアウト
    先行10店舗 パイロット運用                    :p3_1, after p2_2, 7d
    100店舗 地方展開 (関東・近畿)                :p3_2, after p3_1, 14d
    section フェーズ4: 全国47都道府県展開
    1,000店舗 / 100万会員 フルオープン           :p4_1, after p3_2, 30d
```

### フェーズ詳細と安全ガード
1. **フェーズ0: セキュリティ・Git履歴パージの完了**:
   - リポジトリのPrivate化を完全確認し、共同開発者の承認を得てGit履歴の機密情報をパージ。
2. **フェーズ1: Firebase本番環境の最小構成立ち上げ**:
   - Blazeプラン適用、予算アラート（第一段階: 月1万円、第二段階: 月5万円）を設定。
   - `firestore.rules` と `storage.rules` を本番Firebaseへデプロイ。
3. **フェーズ2: データマイグレーションとデュアルライト**:
   - `server/private_storage/` のデータを Firestore へ初期インポート。
   - 既存APIとFirestoreの双方へ書き込みを行い、データの完全一致を自動検証スクリプトで照合。
4. **フェーズ3: パイロット運用と負荷テスト**:
   - 先行10店舗・限定会員（1,000人）での先行チェックイン・動画制作パイプライン実証。
   - k6 または Locust による疑似10万会員・300 QPSのスパイク負荷テストを実施。
5. **フェーズ4: 全国47都道府県フルオープン**:
   - 全店舗・会員向けにCloud CDNキャッシュとマルチリージョンFirestoreを展開。

---

## 10. 機能テスト合格と性能実証の明確な区分（重要）

> [!IMPORTANT]
> **本プロジェクトにおける「131項目の機能テスト合格」と「100万人対応の性能実証」は明確に区別されます。**
> 
> 1. **131項目の機能テスト（検証完了済み）**:
>    - 認証・認可、権限昇格の阻止、テナント分離、非公開情報の保護、セキュリティルールの構文・ロジックの正確性を **「単一・低多重度環境下での論理的正しさ」** として実証したものです。
> 2. **100万人対応の性能実証（今後のフェーズで実施）**:
>    - 600 QPSの高負荷、数万人の同時チェックイン、月4,000本レンダリング時の分散カウンタ整合性、ネットワーク遅延、コンテナスケールアウトの応答時間は **「物理的スケーラビリティの検証」** であり、今後のステージング環境（フェーズ3）において専用の負荷試験ツールを用いて実証します。
