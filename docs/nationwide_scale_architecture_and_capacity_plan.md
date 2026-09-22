# ご縁ガール 全国展開システム設計書・キャパシティ計画書 (改訂第3版)
## 参加企業1,000件 / 登録会員100万人 / 月4,000本動画制作 対応アーキテクチャ

- **文書バージョン**: 3.0.0
- **改訂日**: 2026年9月22日
- **対象規模**: 参加企業・店舗 1,000件、登録会員 100万人、動画制作 月4,000本、全国47都道府県展開
- **ステータス**: 設計完了・ローカルEmulatorおよびCloud Run API実証済み（実クラウド未デプロイ・課金未発生）

> [!IMPORTANT]
> **【性能検証に関する明確な区分】**
> 本設計書における各種数値は、100万人規模を支えるための論理設計およびキャパシティ計画です。
> 現在実施している機能テスト（107項目）およびEmulator/API実動作テスト（31項目）の合格は、**「低多重度環境におけるアクセス制御・暗号化・認可ロジックの論理的正しさ」** を検証したものであり、**100万人規模の実トラフィックに対する物理的スケーラビリティが実証されたわけではありません**。物理的耐久性の実証は、後述のステージング環境負荷試験（k6/Locust）にて実施します。

---

## 1. 全国展開システム構成図

全国47都道府県の会員アクセスと、1,000店舗・月4,000本の動画制作キューを安全・安価に処理する完全サーバーレス・非同期イベント駆動型アーキテクチャです。

```mermaid
flowchart TB
    subgraph Clients["クライアント層 (マルチプラットフォーム)"]
        MemberApp["一般会員 Web / PWA (登録100万人)<br/>・等身大パネル画像認識 + GPS (QR不要)<br/>・ポイント交換 / ショート動画視聴"]
        StorePortal["企業・店舗管理ポータル (1,000件)<br/>・複数店舗切替<br/>・素材アップロード / 動画承認"]
        AdminStudio["運営・制作スタジオ<br/>・Veo動画生成パイプライン監視<br/>・全国キャンペーン / 監査ログ"]
    end

    subgraph EdgeCDN["エッジ & 認証層"]
        CloudArmor["Cloud Armor (エッジ防護)<br/>・全体許容 600 QPS<br/>・単一IPレート制限: 20 req/s<br/>・Bot / WAF ルール"]
        CloudCDN["Cloud CDN / Hosting<br/>・静的アセット / キャラクタ画像<br/>・動画サムネイル キャッシュ (95%+)"]
        FirebaseAuth["Firebase Authentication<br/>・軽量Custom Claims (Role/EntIdのみ)<br/>・100万会員IDトークン発行"]
    end

    subgraph Compute["コンピュート & サーバーサイド認可層 (Cloud Run)"]
        APIGateway["Cloud Run: コアAPIサーバー<br/>・JWT検証 & DBベース店舗権限認可<br/>・パネル画像照合 & GPS 距離判定<br/>・オートスケール: 最小0〜最大50"]
        WorkerService["Cloud Run: 動画レンダリングワーカー<br/>・FFmpeg / Remotion コンテナ<br/>・Veo / Gemini / TTS API連携"]
    end

    subgraph AsyncQueue["非同期メッセージング & 流量制御"]
        CloudTasks["Cloud Tasks (流量制御・ディスパッチ)<br/>・Veo / Vertex AI / TTS API レート保護<br/>・LINE / メール通知キュー"]
        PubSub["Cloud Pub/Sub (イベント駆動)<br/>・動画生成トリガー<br/>・監査ログ・アナリティクス集約"]
    end

    subgraph StorageData["データ & ストレージ層"]
        Firestore["Cloud Firestore (分散NoSQL)<br/>・複数店舗権限コレクション<br/>・分散カウンタ (ホットスポット防止)<br/>・日次チェックイン排他ロック"]
        CloudStorageHot["Cloud Storage (Hot Tier)<br/>・入稿素材 / 納品完成動画<br/>・署名付きURL配信"]
        CloudStorageCold["Cloud Storage (Nearline/Coldline)<br/>・30日/90日ライフサイクル自動階層化"]
    end

    subgraph External["外部連携サービス (AI・通知)"]
        GeminiAPI["Vertex AI (Gemini 1.5 Flash)<br/>・企画・構成・台本自動生成"]
        VeoAPI["Vertex AI (Veo / VideoFX)<br/>・高精細AI動画生成 (秒単位課金)"]
        TTS["Cloud Text-to-Speech<br/>・キャラクター音声合成"]
        MessagingGW["通知ゲートウェイ<br/>・LINE Messaging API / Amazon SES"]
    end

    %% リクエストフロー
    MemberApp --> CloudArmor --> CloudCDN --> APIGateway
    StorePortal --> CloudArmor --> APIGateway
    AdminStudio --> CloudArmor --> APIGateway

    MemberApp -.-> FirebaseAuth
    StorePortal -.-> FirebaseAuth
    AdminStudio -.-> FirebaseAuth

    APIGateway --> Firestore
    APIGateway --> CloudTasks
    APIGateway --> PubSub
    APIGateway --> CloudStorageHot

    PubSub --> WorkerService
    CloudTasks --> WorkerService
    WorkerService --> GeminiAPI
    WorkerService --> VeoAPI
    WorkerService --> TTS
    WorkerService --> CloudStorageHot
    WorkerService --> Firestore

    CloudTasks --> MessagingGW
    CloudStorageHot --> CloudStorageCold
```

---

## 2. トラフィック指標とレート制限の明確化

### 2.1 会員数指標の厳密な定義
- **登録会員数**: **1,000,000 人 (100万人)**（DBにアカウントが存在する総数）
- **月間アクティブ会員数 (MAU)**: **300,000 〜 400,000 人**（月に1回以上利用。Firebase Auth の課金対象）
- **日次アクティブ会員数 (DAU)**: **50,000 〜 100,000 人**（平日〜週末）
- **ピーク時同時アクセス数**: **5,000 〜 10,000 人**（全国キャンペーンや週末昼時の同時接続数）

### 2.2 システム全体スループット (600 QPS) と 単一IP制限 (20 req/s) の両立
- **システム全体集約スループット (最大 600 QPS)**:
  - 全国47都道府県に分散する会員端末からのリクエストが、Cloud Run APIクラスタ全体に集約された際のピークスループット。
  - Cloud Run インスタンス（最大50台、各コンテナ同時処理数80）により、全体600 QPSは十分な余裕（コンテナあたり約12 QPS）で処理されます。
- **単一IPアドレスDoS防護制限 (20 req/sec)**:
  - 単一のスマートフォン端末や悪意のあるBotからの連打攻撃を、エッジ（Cloud Armor）で即座に遮断（HTTP 429）するためのセキュリティ閾値。
  - 一般ユーザーの通常操作（1〜3 req/sec）に干渉することなく、攻撃のみを排除します。

---

## 3. キャラクターパネルのチェックイン方式（QR不要・従来企画維持）

### 3.1 チェックイン仕様（最重要）
- **QRコードは一切不要**: 店舗頭に設置された「ご縁ガール等身大キャラクターパネル」にスマホカメラを向けるだけで認識する、世界観を壊さない体験を提供。
- **チェックインフロー**:
  1. **GPS位置確認**: 端末座標（経緯度）と登録店舗座標の距離を計算（100m以内）。
  2. **カメラ画像認識**: 撮影されたパネル画像の特徴（キャラクター・衣装シグネチャ）を照合。
  3. **重複排除**: 同一ユーザー・同一店舗・同日のチェックインをFirestoreトランザクションで排他制御。
  4. **ポイント・スタンプ帳同期**: **100pt** を即時付与し、ポイント台帳およびご縁スタンプ帳に記録。

```mermaid
sequenceDiagram
    autonumber
    actor User as 会員スマホ (PWA)
    participant Panel as 店頭 等身大パネル
    participant API as Cloud Run (API)
    participant FS as Firestore (トランザクション)

    User->>Panel: 店頭到着 (キャラクターパネルを目視)
    User->>User: 1. カメラでパネルをフレームに収める (ライブ認識)
    User->>User: 2. GPS座標取得 (経緯度, 精度accuracy)
    User->>API: POST /api/checkin/panel (店舗ID, GPS座標, パネル画像特徴)

    Note over API: 検証1: GPS距離計算 (店舗座標から100m以内)
    Note over API: 検証2: GPS精度判定 (accuracy <= 100m)
    Note over API: 検証3: キャラクターパネル画像特徴照合 (スコア >= 70%)

    alt 条件不適合 (距離超過 / 別キャラパネル等)
        API-->>User: 400 / 422 エラー通知
    else 検証合格
        API->>FS: トランザクション開始
        Note over FS: 検証4: `daily_checkins/{userId}_{storeId}_{YYYYMMDD}` 排他ロック
        alt 本日すでにチェックイン済み
            FS-->>API: 409 Conflict
            API-->>User: 409 Conflict (本日はすでにチェックイン済みです)
        else 初回チェックイン
            FS->>FS: チェックインレコード作成 (一意ID)
            FS->>FS: 会員ポイント +100pt 付与
            FS->>FS: ポイント台帳 (point_transactions) 追記
            FS->>FS: ご縁スタンプ帳 (stamp_book) 訪問更新
            FS-->>API: コミット完了
            API-->>User: 200 OK (100pt獲得！スタンプ帳更新完了)
        end
    end
```

### 3.2 不正リスクと追加対策（パネル読み取り体験を100%維持する案）
固定パネルとGPSの組み合わせには、以下の不正リスクが存在します：
- **リスク1: パネル写真の使い回し**（現地で撮った写真やWeb画像を自宅のPC画面に表示して撮影）。
- **リスク2: GPSスプーフィング**（位置偽装アプリによる遠隔チェックイン）。

**【キャラクターパネル体験を維持した追加対策案（要承認）】**:
1. **案1（推奨）:「ライブ撮影・手ブレ検知（Live Liveness Verification）」**:
   - 静止画ファイルのアップロードを禁止し、カメラのライブビデオストリームから微小な手ブレや輝度の揺らぎをクライアントJSで検出し、実物パネルの生撮影を保証。
2. **案2（推奨）:「店舗内Wi-Fi/Bluetooth微弱電波アシスト」**:
   - 店舗のフリーWi-FiのSSIDや微弱Bluetoothビーコン電波を検知した場合、信頼度スコアを大幅に加点（電波がなくてもGPS+パネル画像で通常通りチェックイン可能とする二段構え）。
3. **案3:「滞在確定タイマー（ソフトガード）」**:
   - パネル読み取り後、店内での飲食・見学（例: 3分以上の滞在）を経てポイントが確定する仕組み。

---

## 4. AI動画制作費用の再計算（Veo動画生成を含む正式試算）

Google DeepMind の最新動画生成AI **Google Veo (Veo 2 / Vertex AI)** を組み込んだ場合の、月4,000本制作にかかる詳細費用を算出いたします。

### 4.1 1本あたりの制作仕様と前提条件
- **動画フォーマット**: 縦型ショート動画（15秒〜30秒、1080×1920フルHD）
- **Veo生成秒数**: 1本あたり **10秒分**（5秒のキービジュアルカット × 2シーン）をVeoで生成。残りは店舗写真・Imagen 3静止画・テロップ・BGM・方言ナレーションをFFmpegで合成。
- **再生成率**: クオリティ不適合による再生成率を **20%**（1本完成あたり1.2回生成）と設定。

### 4.2 費用算出明細（1本あたり ＆ 月4,000本）

| 項目 | 単価・計算根拠 | 1本あたり費用 | 月4,000本費用 (円) | 状態 |
| :--- | :--- | :--- | :--- | :--- |
| **① Gemini 1.5 Flash (台本・構成)** | 約1,500トークン ($0.075/100万トークン) | 約 0.02 円 | **約 100 円** | 公式確認済 |
| **② Veo 動画生成 (キーカット)** | 1秒あたり約 $0.25 (約37.5円)<br/>10秒 × 1.2回(再生成) ＝ 12秒生成 | 約 450 円 | **約 1,800,000 円** | 2026年想定/プレビュー |
| **③ Imagen 3 (画像・背景生成)** | 1枚あたり約 $0.03 (約4.5円) × 2枚 | 約 9 円 | **約 36,000 円** | 公式確認済 |
| **④ Cloud Text-to-Speech (音声合成)** | 100万字あたり$16 (約2,400円)<br/>1本200字 ＝ 約 0.48 円 | 約 0.5 円 | **約 2,000 円** | 公式確認済 |
| **⑤ FFmpeg / Cloud Run レンダリング** | 2 vCPU / 4GiB × 90秒 (約 3.7 円) | 約 3.7 円 | **約 15,000 円** | 公式確認済 |
| **⑥ Cloud Storage (原本・中間保管)** | 1本30MB × 4,000本 ＝ 120GB/月増分<br/>$0.026/GB ＝ 約470円 (累積按分) | 約 2.5 円 | **約 10,000 円** | 公式確認済 |
| **⑦ 納品・ダウンロード通信費** | 120GB 配信 (Cloud CDN / Egress) | 約 2.0 円 | **約 8,000 円** | 公式確認済 |
| **合計 AI動画制作原価** | ─── | **約 467.7 円 / 本** | **約 1,871,100 円 / 月** | ─── |

> [!WARNING]
> **【動画制作費用の再精査結果】**
> - 前回の「月18,000円（1本4.5円）」は、Veoを使用せず「Gemini台本＋静止画スライドショー＋FFmpegレンダリング」のみを想定した最小構成原価でした。
> - **Veoによる実動画生成を組み込む場合、動画制作原価は「月額 約187万円（1本あたり約468円）」** となります。
> - 店舗1件あたり月4本納品する場合、**1店舗あたりの動画原価は約 1,870 円/月** となります。店舗参加費（月額1万〜3万円等）の設定により十分に利益化が可能です。
> - ※Veoのバッチ割引枠や確定エンタープライズ料金については、クラウド契約時にGoogle社との間で確定させる必要があります（一部「未確認（ベータティア）」扱い）。

---

## 5. 全国展開時の月額インフラ費用（動画制作原価と完全分離）

動画制作原価（約187万円）を除外した、100万会員（MAU 35万人）・1,000店舗の**純粋なプラットフォームインフラ維持費**の内訳です。

| 区分 | サービス構成 | 月額費用 (円) | 概要 |
| :--- | :--- | :--- | :--- |
| **① ネットワーク・CDN** | Cloud CDN / Cloud Armor / 転送量 | **約 270,000 円** | エッジキャッシュ95%、DDoS防護 |
| **② 認証・会員基盤** | Firebase Authentication | **約 247,500 円** | MAU 35万人 (無料枠超過分) |
| **③ データベース基盤** | Cloud Firestore | **約 68,000 円** | 日次100万Read / 25万Write、分散カウンタ |
| **④ API・コンピュート** | Cloud Run (APIゲートウェイ) | **約 45,000 円** | 最大50台オートスケール |
| **⑤ ストレージ保管** | Cloud Storage (Hot/Cold) | **約 25,000 円** | 静的素材、自動ライフサイクル保管 |
| **⑥ 監視・DNS・ログ** | Cloud Monitoring / Cloud DNS | **約 12,000 円** | 監査ログ・システムメトリクス |
| **インフラ費用 合計** | ─── | **約 667,500 円 / 月** | **純粋なプラットフォーム運用費** |

### 総合月額運用コスト
- **プラットフォームインフラ費用**: **約 67 万円 / 月**
- **AI動画制作原価 (月4,000本・Veo含む)**: **約 187 万円 / 月**
- **総合月額原価 合計**: **約 254 万円 / 月**（店舗1件あたり 約 2,540 円/月）

---

## 6. 費用管理と安全対策（自動停止機構の整理）

Google Cloud の「予算アラート」は通知のみであり自動課金停止を行わないため、以下の技術的ガードレールを多重配備します。

1. **Cloud Run 最大インスタンス数のハードリミット**:
   - APIサーバー: `--max-instances=50`
   - 動画ワーカー: `--max-instances=10`
   - ※過剰なトラフィックが発生しても、インスタンス増殖による課金爆発を物理的に抑止（超過分は HTTP 429）。
2. **AIジョブ停止機構（Cloud Tasksディスパッチ制御）**:
   - 月間動画生成数が 4,000 本に達した場合、または日次生成枠（200本）を超えた場合、Cloud Tasks のキューを一時停止（`PAUSE`）し、Veo APIの呼び出しを即座にブロック。
3. **Cloud Billing 予算Pub/Sub連携による自動シャットダウン回路**:
   - 設定上限（例: 月額250万円）の100%に達した際、Cloud Functions が課金アカウントからプロジェクトを一時切断、またはCloud Runインスタンスを0台に強制変更。
   - **本番停止による影響**: サービス全体が一時的に利用不可となるため、まずは「AI生成キューのみ停止（月187万の主要因を遮断）」し、会員画面・チェックイン等の低コストサービスは継続する**多段階シャットダウン**を推奨。

---

## 7. 実クラウド検証環境の構築手順（事前準備）

本番環境とは完全に分離された **「検証用Firebaseプロジェクト（`goengirl-staging`）」** の構築ロードマップです。

```
[ステップ1: GCPプロジェクト作成]
・プロジェクトID: goengirl-staging
・組織・請求先アカウント紐付け (要ユーザー承認)

[ステップ2: Firebase追加 & Blaze有効化]
・firebase projects:addfirebase goengirl-staging
・Blazeプラン適用 (要ユーザー承認)
・予算アラート設定 (検証用: 月額上限 10,000円)

[ステップ3: セキュリティルールのデプロイ]
・firebase deploy --only firestore:rules,storage --project goengirl-staging
(※Emulatorで検証済みの firestore.rules, storage.rules をそのまま適用)

[ステップ4: Cloud Run 検証用APIデプロイ]
・gcloud run deploy goengirl-api-staging \
    --source . \
    --region asia-northeast1 \
    --min-instances 0 \
    --max-instances 2 \
    --set-env-vars NODE_ENV=staging \
    --project goengirl-staging
```
