# ご縁ガール 全国展開システム設計書・キャパシティ計画書 (改訂第2版)
## 参加企業1,000件 / 登録会員100万人 / 月4,000本動画制作 対応アーキテクチャ

- **文書バージョン**: 2.0.0
- **改訂日**: 2026年9月22日
- **対象規模**: 参加企業・店舗 1,000件、登録会員 100万人、動画制作 月4,000本、全国47都道府県展開
- **ステータス**: 設計完了・ローカルEmulator検証対応（実クラウド未デプロイ・課金未発生）

> [!IMPORTANT]
> **【性能検証に関する前提定義】**
> 本ドキュメントは、全国展開規模（100万会員・4,000本動画）に耐えうるアーキテクチャの論理設計およびキャパシティ試算をまとめたものです。
> 現行の131項目テスト合格は「単一・低多重度におけるセキュリティルールと機能ロジックの正しさ」を検証したものであり、**現段階で100万人規模の実トラフィックに対する物理的スケーラビリティが実証されたわけではありません**。物理的耐久性の実証は、後述のフェーズ3におけるステージング負荷試験環境にて実施します。

---

## 1. 全国展開システム構成図

全国47都道府県の会員アクセスと、1,000店舗・月4,000本の動画制作キューを安全・安価に処理する完全サーバーレス・非同期イベント駆動型アーキテクチャです。

```mermaid
flowchart TB
    subgraph Clients["クライアント層 (マルチプラットフォーム)"]
        MemberApp["一般会員 Web / PWA<br/>・GPS + 来店QRスキャン<br/>・ポイント交換 / ショート動画視聴"]
        StorePortal["企業・店舗管理ポータル (1,000件)<br/>・複数店舗切替<br/>・素材アップロード / 動画承認"]
        AdminStudio["運営・制作スタジオ<br/>・動画生成パイプライン監視<br/>・全国キャンペーン / 監査ログ"]
    end

    subgraph EdgeCDN["エッジ & 認証層"]
        CloudArmor["Cloud Armor (エッジ防護)<br/>・全体許容 600 QPS<br/>・単一IPレート制限: 20 req/s<br/>・Bot / WAF ルール"]
        CloudCDN["Cloud CDN / Hosting<br/>・静的アセット / キャラクタ画像<br/>・動画サムネイル キャッシュ (95%+)"]
        FirebaseAuth["Firebase Authentication<br/>・軽量Custom Claims (Role/EntIdのみ)<br/>・100万会員IDトークン発行"]
    end

    subgraph Compute["コンピュート & サーバーサイド認可層 (Cloud Run)"]
        APIGateway["Cloud Run: コアAPIサーバー<br/>・JWT検証 & DBベース店舗権限認可<br/>・GPS + 店舗QR 二要素チェックイン<br/>・オートスケール: 最小0〜最大50"]
        WorkerService["Cloud Run: 動画レンダリングワーカー<br/>・FFmpeg / Remotion コンテナ<br/>・外部API制限に合わせた並列制御"]
    end

    subgraph AsyncQueue["非同期メッセージング & 流量制御"]
        CloudTasks["Cloud Tasks (流量制御・ディスパッチ)<br/>・Vertex AI / TTS API レート保護<br/>・LINE / メール通知キュー"]
        PubSub["Cloud Pub/Sub (イベント駆動)<br/>・動画生成トリガー<br/>・監査ログ・アナリティクス集約"]
    end

    subgraph StorageData["データ & ストレージ層"]
        Firestore["Cloud Firestore (分散NoSQL)<br/>・複数店舗権限コレクション<br/>・分散カウンタ (ホットスポット防止)<br/>・監査ログ (追記専用)"]
        CloudStorageHot["Cloud Storage (Hot Tier)<br/>・入稿素材 / 納品完成動画<br/>・署名付きURL配信"]
        CloudStorageCold["Cloud Storage (Nearline/Coldline)<br/>・30日/90日ライフサイクル自動階層化"]
    end

    subgraph External["外部連携サービス (Sandbox/本番)"]
        GeminiAPI["Vertex AI (Gemini 1.5 Flash)<br/>・店舗PR原稿 / ナレーション自動生成"]
        TTS["Cloud Text-to-Speech<br/>・多言語 / 方言キャラクター音声合成"]
        MessagingGW["通知ゲートウェイ<br/>・LINE Messaging API<br/>・Amazon SES / SendGrid"]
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
    WorkerService --> TTS
    WorkerService --> CloudStorageHot
    WorkerService --> Firestore

    CloudTasks --> MessagingGW
    CloudStorageHot --> CloudStorageCold
```

---

## 2. トラフィック指標とレート制限の明確化（矛盾の解消）

### 2.1 会員数指標の厳密な定義
- **登録会員数**: **1,000,000 人 (100万人)**（DBにアカウントが存在する総数）
- **月間アクティブ会員数 (MAU)**: **300,000 〜 400,000 人**（月に1回以上アクセスする実利用者。Firebase Auth の課金対象）
- **日次アクティブ会員数 (DAU)**: **50,000 〜 100,000 人**（通常平日〜週末）
- **ピーク時同時アクセス数**: **5,000 〜 10,000 人**（全国キャンペーンや週末昼時の同時接続数）

### 2.2 システム全体スループット (600 QPS) と 単一IP制限 (20 req/s) の関係
- **システム全体スループット (最大 600 QPS)**:
  - 全国47都道府県に分散する数万人の会員端末からのリクエストが、Cloud Run APIクラスタ全体に集約された際のスループット上限。
  - Cloud Run インスタンス（最大50台、各コンテナ同時処理数80）により、600 QPS（各コンテナあたり約12 QPS）は十分な余裕をもって処理されます。
- **クライアント個別IPレート制限 (20 req/sec)**:
  - 単一のスマートフォンや家庭用Wi-Fi（同一送信元IP）からの過剰な連打・悪意のあるスクレイピング・Bot攻撃を、エッジ（Cloud Armor / リバースプロキシ）で即座に遮断（HTTP 429）するためのセキュリティ閾値。
  - 一般利用者の通常操作（1〜3 req/sec）を妨げることなく、DoS攻撃のみを遮断します。

---

## 3. 企業・複数店舗の管理権限設計（Custom Claims 1KB制約の解決）

### 3.1 Custom Claims ペイロード制限問題
Firebase Authentication の Custom Claims には **「最大1,000バイト（1KB）」** というハードリミットが存在します。
1社で20店舗〜100店舗を展開するチェーン企業において、店舗IDリスト（UUID）をトークン内に直接埋め込むと、トークンサイズ超過エラー（`claims-too-large`）が発生し、ログイン不能に陥ります。

### 3.2 是正アーキテクチャ: 軽量トークン + DBベース権限認可
Custom Claims には固定長（数十バイト）の識別情報のみを保持し、具体的な店舗権限は Firestore で管理、Cloud Run 側で認可判定を行います。

#### ① Firebase Auth Token (Custom Claims)
```json
{
  "https://goengirl.jp/roles": {
    "role": "enterprise_admin",
    "enterprise_id": "ENT_TOKYO_001"
  }
}
```

#### ② Firestore 権限コレクション (`/enterprises/{entId}/user_permissions/{uid}`)
```json
{
  "uid": "USER_ABC_123",
  "enterprise_id": "ENT_TOKYO_001",
  "role": "enterprise_admin",
  "is_all_stores": true,
  "assigned_stores": ["ST_SHIBUYA_01", "ST_SHINJUKU_02", "ST_IKEBUKURO_03"],
  "permissions": ["video:approve", "video:upload", "analytics:read"],
  "updated_at": "2026-09-22T00:00:00Z"
}
```

#### ③ サーバーサイド認可フロー (Cloud Run)
1. クライアントが Authorization ヘッダーに ID Token を付与してリクエスト。
2. Cloud Run が Firebase Admin SDK でトークンを検証し、`uid`, `role`, `enterprise_id` を取得。
3. `enterprise_admin` が特定店舗（`ST_SHIBUYA_01`）を操作する場合、インメモリキャッシュ（TTL 5分）または Firestore から権限ドキュメントを取得し、`assigned_stores` に含まれるかを高速判定。
4. これにより、店舗数が数百件に拡大してもトークン制限に抵触せず、権限変更もトークン再発行を待たずに即時反映されます。

---

## 4. GPS多要素チェックイン・ポイント二重付与防止設計

### 4.1 GPS単一依存の排除（多要素検証: MFA-Checkin）
GPS測位はビルの谷間や地下街での位置ブレ（数十メートルの誤差）が発生するほか、Android等の開発者向けオプションによる「位置情報偽装アプリ（Fake GPS）」が容易に利用可能です。そのため、**GPS情報単独で来店を確定させない多要素検証** を導入します。

```mermaid
sequenceDiagram
    autonumber
    actor User as 会員スマホ (PWA)
    participant Store as 店舗 (SDパネル / レジ)
    participant API as Cloud Run (API)
    participant FS as Firestore (トランザクション)

    User->>Store: 来店 (卓上SDパネル等の動的QRコードを目視)
    User->>User: 1. カメラで動的QRスキャン (店舗固有シークレット + 有効期限)
    User->>User: 2. W3C Geolocation API取得 (経緯度, 精度accuracy)
    User->>API: POST /api/checkin (QRトークン, 経緯度, タイムスタンプ)

    Note over API: 検証1: QRトークンの署名 & タイムスタンプ検証 (有効期限3分以内)
    Note over API: 検証2: GPS距離計算 (店舗座標と端末座標の乖離 <= 100m)
    Note over API: 検証3: accuracy <= 100m (粗い推定位置を遮断)

    alt QR無効 または 距離乖離
        API-->>User: 400 Bad Request (店舗にチェックインできませんでした)
    else 検証合格
        API->>FS: トランザクション開始
        Note over FS: 検証4: `daily_checkins/{userId}_{storeId}_{YYYYMMDD}` 排他ロック
        alt 本日すでに付与済み
            FS-->>API: 競合 (409 Conflict)
            API-->>User: 409 Conflict (本日はすでにチェックイン済みです)
        else 初回チェックイン
            FS->>FS: チェックインレコード作成 (一意ID)
            FS->>FS: 会員ポイント加算
            FS->>FS: 店舗集計分散カウンタ (+1)
            FS-->>API: コミット成功
            API-->>User: 200 OK (ポイント付与完了)
        end
    end
```

---

## 5. 月4,000本のAI動画制作・納品基盤の再試算

### 5.1 スループットと処理時間
- **月間目標**: 4,000本（全国1,000店舗 × 月4本）
- **稼働日**: 月20日 ＝ **日あたり 200本**
- **コア時間帯**: 1日10時間 ＝ **時あたり 20本（3分に1本）**
- **レンダリング所要時間**: 15〜30秒の縦型動画 ＝ コンテナ1台で **約60秒〜90秒**

### 5.2 外部API制限（Quotas）と流量制御
| API | クォータ制限（標準ティア） | 本システムでのピーク消費 | 対策 |
| :--- | :--- | :--- | :--- |
| **Vertex AI (Gemini 1.5 Flash)** | 1,000 RPM (Requests/分) | 最大 10 RPM (時あたり20〜50本) | 余裕あり。Cloud Tasks で並列度制御 |
| **Cloud Text-to-Speech** | 300 リクエスト/分 | 最大 10 リクエスト/分 | 余裕あり。合成音声をキャッシュ |
| **Cloud Run レンダリングワーカー** | 最大同時コンテナ数 100 | 常時 2〜4台、ピーク 10台 | CPU 2コア / メモリ 4GiB コンテナ |

### 5.3 制作費用の再精査（月4,000本あたり）
- **Vertex AI (Gemini Flash 原稿生成)**: 4,000回 × 約1,000トークン ＝ 約 600 円/月
- **Cloud Text-to-Speech (ナレーション合成)**: 4,000本 × 約200文字 ＝ 約 800,000文字 ＝ 約 2,400 円/月
- **Cloud Run (レンダリング計算資源)**: 4,000本 × 90秒 ＝ 360,000 vCPU秒 ＝ 約 15,000 円/月
- **合計動画生成原価**: **約 18,000 円 / 月（1本あたりわずか 4.5 円）**

---

## 6. インフラ自動拡張と費用制御の両立（サーキットブレーカー）

オートスケールによる突発的な課金爆発（数千ドルの請求事故）を物理的に阻止するため、多重のハードリミットを実装します。

1. **Cloud Run インスタンス上限の強制**:
   - APIサーバー: `--max-instances=50`
   - 動画レンダリングワーカー: `--max-instances=10`
   - ※アクセスが限界を超えた場合は HTTP 429（Too Many Requests）を返し、インフラ費用を一定枠内に固定。
2. **Cloud Storage 容量・MIME制限**:
   - セキュリティルールで1ファイル最大100MB、画像・動画以外のアップロードを完全遮断。
3. **Google Cloud 予算アラート + 自動シャットダウン回路**:
   - 予算通知（例: 月額30万円、50万円、70万円）を Pub/Sub トピックへ連携。
   - 上限額（例: 70万円）に到達した場合、Cloud Functions が Cloud Run の最大インスタンス数を `0` に変更し、課金増加を自動停止させる緊急サーキットブレーカーを構築可能。

---

## 7. 月額運営費試算の再精査・詳細内訳（月額約70万円の区分）

全国1,000店舗・登録会員100万人（月間MAU 35万人想定）・月4,000本動画制作時の月額インフラ費用（2026年レート: $1 = 150円換算）。

| 区分 | 内訳サービス | 算定根拠 | 月額費用 (円) | 構成比 |
| :--- | :--- | :--- | :--- | :--- |
| **① 動画生成・制作基盤** | Vertex AI (Gemini Flash)<br/>Cloud Text-to-Speech<br/>Cloud Run (レンダリング) | 月4,000本生成<br/>ナレーション合成 80万字<br/>360,000 vCPU秒 | **約 18,000 円** | 2.6% |
| **② 認証・会員基盤** | Firebase Authentication | 月間MAU 35万人<br/>(無料枠5万人 + 超過30万人×0.0055ドル) | **約 247,500 円** | 35.6% |
| **③ データベース基盤** | Cloud Firestore | 日次100万回読取 / 25万回書込<br/>分散カウンタ・トランザクション | **約 68,000 円** | 9.8% |
| **④ API・コンピュート** | Cloud Run (コアAPI) | 平均4〜8台稼働<br/>月間 1,500万リクエスト | **約 45,000 円** | 6.5% |
| **⑤ ストレージ保管** | Cloud Storage (Hot/Cold) | 動画・画像原本 (累計約10TB)<br/>30日/90日自動階層化適用 | **約 35,000 円** | 5.0% |
| **⑥ ネットワーク・CDN** | Cloud CDN / Cloud Armor<br/>ネットワーク送信 (Egress) | エッジキャッシュ率95%<br/>月間転送量 約15TB | **約 270,000 円** | 38.8% |
| **⑦ ドメイン・DNS・監視** | Cloud Monitoring / Cloud DNS | 監査ログ・監視メトリクス保管 | **約 12,000 円** | 1.7% |
| **合計** | ─── | ─── | **約 695,500 円** | **100%** |

> [!NOTE]
> **【費用構造の分析】**
> 最大の費用項目は「ネットワーク送信・CDN（約39%）」および「Firebase Auth MAU超過（約36%）」です。
> - PWAのService Workerキャッシュを徹底してCDN転送量を抑制することで、さらに月額10万円〜15万円の圧縮余地があります。
> - 店舗1,000件あたりの月額原価は約695円/店となり、月額数千円〜数万円の店舗参加費モデルにおいて極めて高い営業利益率を確保できます。
