# 縁musubi Phase 2-4C 完成設計書
## ガチャ景品マスター・在庫管理・当選〜受取 一貫管理システム

- **作成日**：2026-12-31
- **対象環境**：テスト環境（`goengirl2`）の調査・設計のみ
- **前提コミット**：Phase 2-4B 完了時点（`871f62d`）
- **ステータス**：**完成設計のみ（コード・API・DB・画面・既存ガチャ・本番環境の変更は一切未実施）**
- **変更禁止領域**：`admin/`・`partner/`・`goen-map/`・`member/`・`member_service/`（今回未変更）、本番環境 `origin`、既存ガチャの抽選履歴・ポイント台帳・会員データ・当選確率・消費ポイント

---

## 1. 現行ガチャのコード調査結果

[member_service/game.mjs](file:///c:/Users/user/Desktop/ご縁ガール2/ご縁ガール/member_service/game.mjs) および [member_service/api.mjs](file:///c:/Users/user/Desktop/ご縁ガール2/ご縁ガール/member_service/api.mjs) の実コードを調査した結果は以下の通りです。

### 1-1. 現行実装の事実
- **API**：`POST /api/member-app/game/gacha`（`api.mjs:205`）→ `spinGacha(repo, uid, now, { externalGamePoints })`（`game.mjs:2271`）
- **消費ポイント**：`GACHA_COST_GAME_POINTS = 200`（ゲームポイント専用・購入ポイント使用不可）
- **抽選ロジック**：`drawGachaEntry()`（`game.mjs:2258`）で `GACHA_TABLE`（`game.mjs:850`）の重み合計100から `randomInt(0, 100)` で決定。無料・480円・980円の会員プランによる確率差なし（完全同一確率）。
- **履歴・台帳保存**：`users/{uid}` 内の `state.game.gachaHistory`（直近50件）および `state.game.pointLedger`（直近100件、`bucket: "game"`）へ `repo.atomic` で保存。
- **在庫・交換・受取管理**：未実装（引換コード `GCH-XXXXXXXX` を生成して履歴に載せるのみ。在庫上限・同時抽選ロック・受取完了処理・期限管理・提供停止代替処理は存在しない）。

### 1-2. 現行コードと Phase 2-4C 指示書仕様の相違点（報告）

| 項目 | 現行コード（`game.mjs:850`） | 指示書で定義された将来の新仕様 | 対応方針 |
|---|---|---|---|
| **賞名称** | `特賞(4%) / S賞(12%) / A賞(28%) / B賞(56%)` | `S賞(4%) / A賞(12%) / B賞(28%) / C賞(56%)` | 過去履歴の旧賞名称（特賞/S/A/B）は**一切書き換えない**。新景品マスター有効化時のみ新賞区分（S/A/B/C）で新規発行する |
| **景品提供元** | S賞に「ほか協賛店舗」、A賞に「那須エリア協賛店舗」が混在（`providerVerified: false`） | **正式参加設置店**または**運営デジタル景品**のみに厳格限定（外部協賛・紹介店キャラ景品は禁止） | 未確認の旧S賞・旧A賞は新景品マスターへ一切登録しない |
| **在庫・受取管理** | なし（無制限排出・受取ステータスなし） | 景品マスター・在庫減算・同時ロック・受取確認・期限管理・停止時代替処理 | 既存 `spinGacha` の抽選確率・200P消費・台帳処理を維持したまま、景品割当層を機能フラグ付きで接続する |
| **同一抽選の二重実行防止** | `requestId` 冪等キーなし | 同一抽選の二重処理防止（`requestId` 冪等キャッシュ） | `spinGacha` に任意の `requestId` 冪等チェックを非破壊追加 |

---

## 2. 現行仕様と新設計の比較

| 観点 | 現行仕様（`ENABLE_PRIZE_MASTER=false`） | Phase 2-4C 新設計（`ENABLE_PRIZE_MASTER=true`） |
|---|---|---|
| 消費ポイント・確率 | 200ゲームP／回、4%/12%/28%/56%、全会員プラン同一 | **完全維持**（変更禁止） |
| 景品ソース | ハードコード4件（`GACHA_TABLE`） | Netlify Blobs 景品マスター（正式参加設置店＋運営デジタル景品のみ） |
| 在庫管理 | なし | Blobs `atomic`（etag楽観ロック）による原子的確保・在庫0除外・再入荷対応 |
| 当選〜受取管理 | 引換コード文字列のみ | 独立チケット管理（`unredeemed → redeemed / expired / replaced`）・店舗受取確認・監査ログ |
| 提供停止・閉店時 | 対応なし | 新規抽選から即時除外＋既当選会員の権利保護（運営承認済み代替景品案内＋履歴保存） |
| 過去履歴・台帳 | `gachaHistory` / `pointLedger` | **1件も改変・削除しない**（完全後方互換） |

---

## 3. 景品マスターのデータ構造

景品マスターの1レコード構造（サーバー管理用）：

```json
{
  "prizeId": "prz_C007_fruit_2027sp",
  "prizeName": "のんのん屋 季節の完熟フルーツ引換券",
  "imageUrl": "/assets/prizes/prz_C007_fruit.jpg",
  "description": "のんのん屋店頭にて対象の季節フルーツ1パックと引き換えできます。",
  "prizeType": "physical",
  "rank": "A",
  "provider": {
    "providerType": "registered_panel_store",
    "storeId": "C007",
    "storeName": "のんのん屋",
    "consentConfirmed": true,
    "consentRef": "CONSENT-2027-C007-01",
    "consentConfirmedAt": 1798600000000
  },
  "regionId": "nasushiobara",
  "inventory": {
    "totalProvided": 30,
    "stock": 30,
    "reserved": 0,
    "redeemed": 0,
    "unlimited": false
  },
  "validity": {
    "validFrom": "2027-03-01",
    "expiresAt": "2027-05-31",
    "claimWindowDays": 30
  },
  "exchange": {
    "conditions": "1会計につき1枚／現金換金・転売不可",
    "receiveMethod": "in_store_staff_confirm",
    "receiveLocation": "のんのん屋 店頭レジ（栃木県那須塩原市島方534-3）",
    "precautions": "定休日・営業時間外は受取不可。在庫状況により同等旬果実となる場合があります。"
  },
  "digitalPayload": null,
  "highValueTerms": null,
  "status": "draft",
  "inDrawPool": false,
  "meta": {
    "createdAt": 1798600000000,
    "updatedAt": 1798600000000,
    "createdBy": "operator_01",
    "approvedBy": null,
    "approvedAt": null
  },
  "auditHistory": [
    { "action": "created", "actor": "operator_01", "note": "初回登録", "at": 1798600000000 }
  ]
}
```

### 実装上推奨する追加項目（提案）
1. **`provider.consentConfirmed` / `consentRef`**：設置店の提供同意確認記録（同意未確認の抽選登録を物理ブロック）。
2. **`inventory.reserved` / `inventory.redeemed` / `inventory.unlimited`**：確保済み数・受取完了数・デジタル景品の無制限フラグ。
3. **`validity.claimWindowDays`**：当選日から何日以内に受け取るかの受取期限（`min(当選日+claimWindowDays, expiresAt)`）。
4. **`inDrawPool`（boolean）**：公開中でも一時的に抽選対象から外すための明示フラグ。
5. **`digitalPayload`**：デジタル景品専用（`digitalType`: `wallpaper | title | story | photo_frame | game_points_refund`、素材URL・付与称号ID・還元P数等）。
6. **`highValueTerms`**：ホテル宿泊券等の高額景品用10項目確認チェックリスト（全項目確認済みでないと `approved` 不可）。
7. **`replacementEligible`（boolean）**：提供停止時の「運営承認済み代替景品」として使用してよいかの明示フラグ。

### 提供元バリデーション（物理制約）
- 許可：`providerType === "registered_panel_store"`（`storeId` が正式設置店マスタに実在）または `providerType === "operator_digital"`（運営デジタル景品）。
- 禁止：外部協賛企業・団体、未登録店舗、紹介店キャラクター景品・紹介店キャラクターカードは登録API/CLI段階で例外拒否。

---

## 4. 在庫管理と景品ライフサイクルの仕組み

### 状態遷移図（10状態）

```mermaid
flowchart LR
    REG["draft（景品登録）"] --> REV["pending_approval（審査待ち）"]
    REV --> APP["approved（承認済み）"]
    APP --> PUB["published（公開・抽選対象可）"]
    PUB -->|"在庫減算で0到達"| OOS["out_of_stock（在庫切れ・抽選自動除外）"]
    OOS -->|"再入荷（stock加算＋監査記録）"| PUB
    PUB -->|"店舗停止・問題発生"| SUS["suspended（提供停止・抽選即時除外）"]
    SUS -->|"再開承認"| PUB
    PUB -->|"today > expiresAt"| EXP["expired（有効期限切れ・抽選自動除外）"]
    OOS --> END["ended（景品終了）"]
    SUS --> END
    EXP --> END
    PUB --> END
```

### 在庫整合性と同時抽選の二重消費防止
1. **抽選対象フィルタ（4条件すべて必須）**：
   - `status === "published"` かつ `inDrawPool === true` かつ `meta.approvedBy` あり
   - `inventory.unlimited === true` または `inventory.stock > 0`
   - `today >= validity.validFrom` かつ `today <= validity.expiresAt`
   - 実物景品の場合、`provider.consentConfirmed === true`
2. **原子的在庫確保（Netlify Blobs `atomic` / etag 楽観ロック）**：
   - 抽選でランク（S/A/B/C）が確定した後、該当ランクの有効景品ドキュメント `game/prizes/item/{prizeId}` に対し `repo.atomic` で `stock > 0` を再検査し、`stock -= 1`・`reserved += 1` を実行。
   - 同時抽選で etag 競合が起きた場合は自動リトライし、`stock === 0` になっていれば `status = "out_of_stock"` に更新したうえで同一ランク内の別有効景品（または運営デジタル景品）へフォールバックする。
3. **再入荷処理**：
   - 運営CLI/APIで `restock` 実行時、`stock += addedQty`・`totalProvided += addedQty` を `atomic` 更新し、`out_of_stock` かつ期限内であれば `published` へ復帰（`auditHistory` に操作者・数量・日時を記録）。

---

## 5. 抽選・当選・受取の処理フロー

```mermaid
flowchart TD
    A["1. 会員がガチャ実行（POST /game/gacha + requestId）"] --> B["2. 冪等性チェック（同一requestIdならキャッシュ結果を即返却）"]
    B --> C["3. 会員ゲームP残高検証（200P以上）＆既存4段階確率でランク確定（S4/A12/B28/C56）"]
    C --> D["4. 当該ランクの有効景品を選定＆Blobs atomicで在庫確保（stock -1 / reserved +1）"]
    D -->|"全店舗景品が在庫0/期限切れ"| D2["同一ランクの運営デジタル景品へ安全代替（確率・200P変更なし）"]
    D --> E["5. 会員ドキュメント atomic更新：200ゲームP消費・pointLedger記録・gachaHistory記録・当選チケット発行"]
    D2 --> E
    E --> F["6. 会員へ当選通知・受取方法案内を表示"]
    F --> G{"景品区分"}
    G -->|"デジタル景品"| H1["即時自動付与（壁紙/称号/ストーリー解放・またはC賞50ゲームP還元）→ status: delivered"]
    G -->|"実物景品"| H2["店頭で引換チケット提示 → 店舗確認＆受取確定API（atomicで unredeemed → redeemed / reserved -1 / redeemed +1）"]
```

### エラー時の整合性維持（補償トランザクション）
- **在庫確保（手順4）が成功した直後に会員ポイント消費（手順5）が失敗した場合**：`catch` ブロック内で確保した `prizeId` の在庫を `atomic` でロールバック（`stock += 1` / `reserved -= 1`）し、在庫リークを防止する。
- **会員ポイント消費（手順5）が成功するまで当選チケットは確定しない**：ポイント残高不足時は在庫に一切触れず即 `400` 返却。

---

## 6. 実物景品とデジタル景品の違い

| 管理項目 | 実物景品（`prizeType: "physical"`・正式参加設置店のみ） | デジタル景品（`prizeType: "digital"`・運営提供のみ） |
|---|---|---|
| **提供元** | 正式参加設置店（`registered_panel_store`） | 運営事務局（`operator_digital`） |
| **在庫管理** | 有限在庫（`stock` / `reserved` / `redeemed` を厳密管理） | 原則 `unlimited: true`（限定配布時のみ有限管理可） |
| **当選時の付与状態** | `unredeemed`（未受取チケット発行＋一意 `claimCode`） | 即時付与して `delivered`（または利用型デジタルは `active`） |
| **受取・本人確認方法** | ① 会員がログイン済みアプリの「当選チケット画面」を店頭スタッフに提示（会員ID末尾＋ニックネーム＋ワンタイム表示コード確認）<br>② 店舗スタッフ立ち会いのもと「店頭で受取完了にする」操作（または店舗確認コード入力）で確定 | アプリ内マイページ／デジタル特典一覧へ即時反映（店舗対応不要） |
| **受取期限・失効** | `claimDeadline = min(当選日 + claimWindowDays, prize.expiresAt)`。超過後は `expired`（未受取失効）。失効分の在庫自動戻しは既定 `false`（運営判断で手動再入荷） | 閲覧・壁紙・称号は無期限または景品設定の `expiresAt` まで利用可。50ゲームP還元は当選時に即時付与完了 |
| **未受取時の扱い** | 期限切れ前にアプリ内でリマインド表示。期限後は `expired` として履歴保持（ポイント返金なし） | 当選時即時付与のため未受取は発生しない |

---

## 7. 景品提供停止・閉店・受取不能時の処理

| 障害ケース | 新規抽選への対応 | 既に当選済み・未受取の会員への対応 |
|---|---|---|
| **在庫切れ** | `out_of_stock` へ自動遷移し新規抽選から除外 | 既に在庫 `reserved` 確保済みのため影響なし（通常通り受取可能） |
| **店舗の提供停止・条件変更** | 運営が `suspended` へ切替し新規抽選を即時停止 | 既当選会員の権利を消さない。受取不可となった場合のみ運営承認済みの代替景品（`replacementEligible: true`）へ振替 |
| **店舗の閉店・長期休業・受取不能** | 景品を `ended` / `suspended` へ切替 | 既当選チケットを勝手に削除せず `replacement_offered` 状態とし、運営が承認済み代替景品（同等ランクの別設置店景品または運営デジタル景品）を付与 |
| **有効期限切れ** | `expired` として新規抽選から自動除外 | 期限内は受取可、期限超過は `expired` として履歴保存 |

- **監査履歴の必須保存**：当選済みチケットの変更・代替・取消（`replaced` / `canceled_by_operator`）は、すべて `ticket.auditHistory[]` に「操作者・理由・旧景品ID・新代替景品ID・日時」を追記し、元レコードを上書き消去しない。

---

## 8. 不正防止とセキュリティ

| リスク | 対策設計 |
|---|---|
| **同一抽選の二重処理** | `POST /game/gacha` に任意の冪等キー `requestId` を導入。`users/{uid}` 内に直近の `processedGachaRequestIds`（最大30件）を保持し、同一 `requestId` 再送時はポイント再消費・再抽選せず初回結果を返却 |
| **在庫の二重消費** | 景品ごとの独立Blobsキー `game/prizes/item/{prizeId}` に対し `repo.atomic`（etag楽観ロック）で原子的デクリメント |
| **当選履歴の改ざん** | 当選チケットはサーバー側（`game/prize_tickets/{ticketId}` および `users/{uid}` 参照）にのみ書き込み、クライアント入力の景品ID・ランク・ステータスは一切信用しない |
| **受取完了の重複処理** | `POST /game/prizes/tickets/:ticketId/redeem` は `atomic` で `status === "unredeemed"` のみ `redeemed` へ一方向遷移（2回目は `409 already_redeemed`） |
| **会員本人のみ閲覧** | 認証トークン（Firebase / LINE検証済み `claims.sub`）と `ticket.uid` の完全一致を強制。他人の `ticketId` 指定は `404` で存在も秘匿 |
| **店舗側の閲覧情報制限** | 将来店舗向け確認を行う場合も、店舗へ開示するのは「自店舗提供景品の引換コード・景品名・受取ステータス・会員ニックネーム」のみ（他店舗景品・会員の個人情報/ポイント残高/他履歴は一切非開示） |
| **運営操作の監査履歴** | 景品登録・承認・公開・停止・再入荷・代替振替のすべてに `operatorId`・`at`・`reason` を `auditHistory` に必須記録 |

---

## 9. API設計（設計案・未実装）

### 会員向けAPI（`member_service/api.mjs` へ追加想定・既存API後方互換維持）

| エンドポイント | 認証 | 役割・動作 |
|---|---|---|
| `GET /api/member-app/game/prizes` | 任意 | 公開中・抽選対象の景品一覧をホワイトリスト項目のみ返却（`consentRef`・内部在庫数・監査ログは非公開。在庫状況は「あり／残りわずか／デジタル」のみ表示） |
| `POST /api/member-app/game/gacha` | 必須 | 既存APIを最小拡張：`requestId` 冪等対応＋機能フラグ `ENABLE_PRIZE_MASTER=true` 時のみ景品マスターから原子的在庫確保＆当選チケット発行（`false` 時は現行 `GACHA_TABLE` そのまま） |
| `GET /api/member-app/game/prizes/tickets` | 必須 | ログイン会員本人の当選チケット一覧（未受取・受取済・期限切れ・代替済）を返却 |
| `POST /api/member-app/game/prizes/tickets/:ticketId/redeem` | 必須 | 実物景品の店頭受取確定（本人確認＋店舗確認コード検証、`unredeemed → redeemed` 一方向遷移、二重処理 `409`） |

### 運営管理CLI（`scripts/prize_cli.mjs`・`admin/` を変更せずテスト環境Blobs管理）
- `create`（景品登録・設置店/運営限定チェック）
- `approve`（審査承認・同意/高額景品10項目検証）
- `publish` / `suspend` / `restock` / `end`
- `replace-ticket`（店舗閉店・提供不能時の既当選会員向け承認済み代替景品振替）
- `sync-blobs --env test`（本番環境・本番サイトIDへの同期を物理拒否）

---

## 10. Netlify Blobs の保存設計

既存リポジトリ（`member-app` ストア・`BlobRepository`）の設計に準拠し、競合を最小化する粒度でキーを分離します。

| Blobsキー | 保存内容 | 書き込み主体 |
|---|---|---|
| `game/prizes/item/{prizeId}` | 景品マスター本体（在庫 `stock/reserved/redeemed`・状態・監査履歴）※景品単位でキー分離し、他景品の抽選と etag 競合させない | CLI（運営操作）＋ `spinGacha`（在庫確保）＋ `redeem`（受取確定） |
| `game/prizes/pool` | ランク別（`S / A / B / C`）の現在有効な `prizeId` インデックス | CLI（公開・停止・再入荷・終了時に更新） |
| `game/prize_tickets/{ticketId}` | 当選チケット本体（`uid`, `memberId`, `prizeId`, `claimCode`, `status`, `expiresAt`, `redeemedAt`, `auditHistory`） | `spinGacha`（発行）＋ `redeem`（受取）＋ CLI（代替振替） |
| `users/{uid}`（既存拡張） | 既存の `gachaHistory`・`pointLedger` は維持し、`prizeTicketIds[]`・`digitalRewards[]`・`processedGachaRequestIds[]` を非破壊追加 | `spinGacha` / `redeem` |

---

## 11. 既存システムとの接続方法（最小変更・非破壊）

| 既存システム | 接続・互換方針 |
|---|---|
| **既存ガチャ（`spinGacha`）** | 機能フラグ `ENABLE_PRIZE_MASTER`（初期値 `false`）で切替。`false` の間は現行 `GACHA_TABLE` が100%そのまま動作。`true` 時も消費200P・確率 `[4/12/28/56]`・`gachaHistory`・`pointLedger` の記録形式を維持 |
| **ゲームポイント台帳** | 既存の `appendLedger(g, { bucket: "game", ... })` をそのまま再利用。購入ポイント・地域貢献スコアには一切触れない |
| **会員ID・Firebase/LINE認証** | 既存の `claims.sub` → `userKey(uid)` および `state.memberId` を当選チケットへそのまま紐付け |
| **設置店情報** | 既存の `REGISTERED_PANEL_STORES`（および店舗マスタの `storeType === "panel"`）を正として提供元を検証 |
| **過去当選履歴の互換** | 既存の `gachaHistory` レコード（特賞/S賞/A賞/B賞）は1件も書き換えずそのまま表示。新方式で当選した履歴のみ `ticketId` と新ランク（S/A/B/C）を付与 |

---

## 12. Phase 2-4C 実装時の変更対象ファイル一覧（予定）

※今回は設計のみのため**すべて未変更**です。

| ファイル | 種別 | 変更概要 |
|---|---|---|
| `member_service/prizes.mjs` | 新規 | 景品マスター・在庫確保・当選チケット発行・受取確定・代替振替・提供元バリデーション |
| `scripts/prize_cli.mjs` | 新規 | 運営用景品管理CLI（登録・承認・公開・停止・再入荷・代替振替・テスト環境Blobs同期） |
| `member_service/game.mjs` | 最小拡張 | `spinGacha` に `requestId` 冪等チェック＋機能フラグ `ENABLE_PRIZE_MASTER` 経由の景品割当フック追加（現行テーブル・確率・台帳維持） |
| `member_service/api.mjs` | 最小拡張 | `/game/prizes`, `/game/prizes/tickets`, `/game/prizes/tickets/:ticketId/redeem` 追加 |
| `member/goen-game.mjs` | 最小拡張（画面接続時） | ガチャタブ内に景品一覧・当選チケット受取操作・デジタル特典表示を追加（他タブ・他画面無変更） |
| `test/prizes_phase2_4c_test.mjs` | 新規 | Phase 2-4C 全要件の単体・API・同時実行テスト |

※`admin/`・`partner/`・`goen-map/`・本番環境 `origin`・Stripe・認証方式は**実装時も一切変更しません**。

---

## 13. テスト項目（実装時に必須検証）

1. **提供元バリデーション**：外部協賛企業・未登録店舗・紹介店キャラ景品の登録が拒否され、正式設置店および運営デジタル景品のみ登録できること。同意未確認・高額景品10項目未確認の公開が拒否されること。
2. **機能フラグ制御**：`ENABLE_PRIZE_MASTER=false` で既存ガチャと100%同一動作、過去履歴（特賞/S/A/B）が一切書き換わらないこと。
3. **確率・プラン公平性**：無料・480円・980円で当選確率（4/12/28/56%）と消費200ゲームPが完全同一であること。
4. **在庫管理・同時抽選**：残り在庫1の景品に対し複数会員が並列同時抽選しても在庫超過（マイナス在庫）せず、1名のみ実物景品・他会員は同一ランク代替（または運営デジタル景品）へ安全フォールバックすること。
5. **同一抽選の二重処理防止**：同一 `requestId` の再送でポイントが二重消費されず初回結果が返ること。
6. **実物・デジタル受取と二重交換防止**：デジタル景品は即時付与、実物景品は店頭受取で `unredeemed → redeemed` となり2回目が `409` 拒否されること。他会員のチケット閲覧・受取が `404` で拒否されること。
7. **提供停止・期限切れ・代替振替**：停止・期限切れ景品が新規抽選から即除外され、既当選会員のチケット履歴が消えず承認済み代替景品への振替履歴が残ること。
8. **補償ロールバック**：会員ポイント消費失敗時に確保済み在庫が自動ロールバックされること。
9. **既存回帰・保護**：既存テスト38件＋スマホ360/390/430px実ブラウザ検証＋`baseline_lock.mjs`＋`partner/` 検証が全PASSすること。

---

## 14. 実装時のリスク

- **リスク1（同一ランク内の有効景品ゼロ状態）**：あるランクの店舗景品がすべて在庫切れ・期限切れになり、かつ代替用の運営デジタル景品も未登録の場合、抽選が成立しなくなる。→ **対策**：各ランク（S/A/B/C）に最低1件の「運営デジタル景品（無制限）」をフォールバック用として登録しておく運用を推奨（または全滅時はポイント未消費でエラー返却）。
- **リスク2（店頭受取の誤操作）**：会員が店頭へ行く前に自分で「受取完了」ボタンを押してしまう誤操作リスク。→ **対策**：受取確定前に確認ダイアログ＋店舗確認コード（4桁の店舗別確認コード）入力方式にするか、スタッフ目視確認ボタンにするかを事前決定する。
- **リスク3（景品表示法・高額景品条件）**：宿泊券等の高額景品は提供施設の書面同意と10項目条件確定前の公開は法的・運用リスクが高い。→ **対策**：コード上の `highValueTerms` ゲートで未確認状態での公開を物理ブロック。

---

## 15. 未決定事項と判断が必要な項目（実装承認前にご確認いただきたい4点）

1. **店頭受取の確認方式（実物景品）**：
   - 案A：店舗スタッフ立ち会いのもと会員画面の「利用済みにする」ボタン押下（既存の商品指定割引券と同じ操作・店舗側負担ゼロ）
   - 案B：店舗ごとの4桁確認コードを店頭で入力して受取確定（会員の誤タップ防止に有効）
2. **各ランクの在庫切れフォールバック用「運営デジタル景品」の用意**：
   - 店舗景品が在庫切れになった際、同一ランクの運営デジタル景品（限定壁紙・限定称号・特別ストーリー等）へ自動代替する設計でよいでしょうか？（※S賞・A賞にも高品位な運営デジタル特典または後日郵送枠を用意するか）
3. **初回テスト環境（`goengirl2`）へ登録する景品構成**：
   - 正式設置店（`C001`・`C007` 等）の同意・提供条件10項目が確認できるまで、テスト環境では「テスト用ダミーではなく確認済みの運営デジタル景品（＋C賞50ゲームP還元）」で疎通検証し、同意確認済みの設置店景品から順次追加する方針でよいでしょうか？
4. **実装範囲の一括承認**：
   - 上記「12. 変更対象ファイル一覧」の通り、バックエンド＋CLI＋API＋テスト（および必要最小限のガチャ画面接続）をテスト環境 `goengirl2` へ実装してよいでしょうか？（機能フラグ `ENABLE_PRIZE_MASTER=false` 初期無効で安全導入）
