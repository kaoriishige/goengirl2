# ご縁ガール プラットフォーム（全国1,000店舗動画制作 ＆ ご縁ネットワーク基盤）

地域キャラクターと提携企業・店舗、紹介協力施設をつなぎ、月間ショート動画の企画・制作・許諾・納品および地域回遊ネットワークを一元管理する統合プラットフォームです。

---

## 1. システム構成

### フロントエンド（静的配信: Port 8089）
- `/` (`index.html`): 企業・店舗向けメインLP
- `/admin/` (`admin/index.html`): 運営管理コンソール（動画制作17機能、ご縁ネットワーク施設管理、Secret Manager接続状態表示）
- `/partner/` (`partner/index.html`): 提携企業・店舗パートナー管理ポータル（今月の動画4本承認、ご縁ネットワーク施設紹介・推薦）
- `/spot/` (`spot/index.html`): 紹介先施設専用確認・素材登録ページ（推測困難トークン・期限・個別/共通許可対応）
- `/voice/` (`voice/index.html`): 声優・ボイスクリエイター専用ポータル（マイク録音スタジオ、公式セリフ集、AI音声利用同意、報酬口座管理）
- `/illustrator/` (`illustrator/index.html`): イラストレーター専用ポータル（作品納品・提出、運営修正やりとり、振込先管理）
- `/video-studio/` (`video-studio/index.html`): AIショート動画自動制作スタジオ (プロトタイプUI)
- `/portal/`: 公式情報ポータル（巡礼ガイド・キャラ図鑑・グッズ）
- `/member/`: 会員向けマイページ（チェックイン・ポイント等）

### 🎬 AIショート動画自動制作スタジオ (全国1,000店舗・月4,000本対応)
- `video_studio/`: Python（OpenAI / Pillow / FFmpeg）による全自動ショート動画制作パイプライン
  - ① AI台本生成 ＆ 冒頭2秒フック最適化 (`gpt-4o-mini` / `gpt-4o`)
  - ② SNS最適化データ生成（キャプション・ハッシュタグ・店舗タグ）
  - ③ 背景収集 ＆ 9:16画像合成 ＆ セーフゾーンテロップ適正配置 (Pillow)
  - ④ 10秒動画化 (Ken Burns) ＆ 音声ミックス (OpenAI TTS) ＆ 4動画一括結合 (FFmpeg 計40秒)
  - ⑤ 完全納品パッケージ化 (`01_完成動画.mp4`, `02_SNS投稿文.txt`, `03_サムネイル画像.jpg`, `04_台本テキスト.txt`, `ZIP`)
- `run_studio.py`: 手動テスト用 Streamlit Web GUI コンソール (`python run_studio.py` で起動)

### バックエンド（検証用APIサーバー: Port 8090）
- Node.js 組み込み標準モジュール（`node:sqlite`, `node:http`, `node:crypto`）によるACIDトランザクション・セキュリティ基盤
- 暗号論的トークン認証（256-bit）、ロールベースアクセス制御（RBAC）、テナント完全分離
- 非公開ディレクトリ（`server/private_storage/`）の物理遮断（直接HTTPアクセス 403 Forbidden）
- 素材バイナリシグネチャ（マジックナンバー）検査 ＆ 拡張子偽装防止
- 外部連絡チャネル（Amazon SES / LINE Messaging API）Sandbox アダプター

---

## 2. ローカル起動方法

### 前提条件
- Node.js v22 以上（組み込み SQLite `node:sqlite` を使用）

### サーバー起動
2つのプロセスを起動します（別ターミナルまたはバックグラウンド実行）：

```bash
# 1. 静的Webサーバーの起動 (Port 8089)
npx -y serve -p 8089 .

# 2. 検証用バックエンドAPIサーバーの起動 (Port 8090)
node server/server.js
```

ブラウザで以下のURLにアクセスします：
- 運営管理コンソール: [http://localhost:8089/admin](http://localhost:8089/admin)
- 企業・店舗ポータル: [http://localhost:8089/partner](http://localhost:8089/partner)

---

## 3. 自動テスト実行方法

本プロジェクトには、指示書の要件を網羅した合計44項目の受入テストが含まれています。

```bash
# ① ご縁ネットワーク基盤 包括的受入テスト（全31項目）
node test/acceptance_test.js

# ② 外部連絡チャネル拡張 受入テスト（全13項目）
node test/communication_acceptance_test.js
```

---

## 4. Mock（モック）部分一覧

検証環境の安全運用と無断外部通信を防止するため、以下の外部サービス連携はMock / Sandboxアダプターで稼働しています：

| コンポーネント | Mock実装内容 | 目的・制約 |
|---|---|---|
| **AI動画生成プロバイダー** | `admin/js/video_manager.js` 内の Mock 生成器 | 課金API（Veo 3.1 Fast / Gemini Omni）の実課金・接続を行わず、パイプライン挙動を検証 |
| **Amazon SES メール配信** | `server/communication_adapter.js` の `sendEmailViaSesSandbox` | 実在外部施設への無断送信を防止。不達（Bounce）・苦情（Complaint）追跡と再送停止ロジックをシミュレーション |
| **LINE Messaging API** | `server/communication_adapter.js` の `sendLineViaApiSandbox` | LINE公式アカウント未連携施設への送信を厳格遮断。Flex Message JSON構文検証およびSandboxログ記録 |
| **Google Secret Manager** | `server/communication_adapter.js` の `getSecretManagerStatus` | APIキー本体をコードや画面へ一切露出させず、「未設定」「テスト設定済み」「本番設定済み」のステータスのみ返却 |

---

## 5. クラウド未接続部分一覧

以下の本番インフラ連携は、本番運用承認後に接続する前提として分離・準備されています：

1. **Cloud Firestore 本番環境**:
   - `firestore.rules`（28コレクションのRBAC・テナント分離ルール）は作成済み。本番Firebaseプロジェクトへのデプロイは未反映。
2. **Cloud Storage 本番環境**:
   - `storage.rules`（MIME・容量制限ルール）は作成済み。本番バケットへのデプロイは未反映。
3. **Amazon SES 本番独自ドメイン送信**:
   - 赤沢温泉旅館の設定は流用せず、ご縁ガールの運営事業者および独自ドメイン（`goengirl.com`等）が確定した後に新規接続。
4. **LINE公式アカウント本番Channel Access Token**:
   - 本番アカウントのWebhookおよびChannel Access TokenはGoogle Secret Manager確定後に接続。
5. **Netlify 本番ホスティング**:
   - 今回の作業では静的サイトの本番公開は未反映。

---

## 6. セキュリティ ＆ 運用原則

- **無断自動一斉送信の禁止**: 問い合わせフォームやSNS DMへのスクレイピング一斉送信は行いません。プレビュー、文面コピー、手動送信記録、管理者テスト送信のみを許可。
- **機能フラグによる送信遮断**: `EMAIL_LIVE_SEND=false`, `LINE_LIVE_SEND=false` により、実在施設への実送信を物理的に遮断。
- **紹介協力と有料案内の完全分離**: 有料参加を断った施設でも、紹介協力に関する選定・公開通知は継続可能。
- **テナント完全分離**: 他店舗の素材、未公開動画、連絡先、契約情報を閲覧・改ざんできないアーキテクチャ。

---

## 7. Unsplash / Pexels ランダム背景画像機能 ＆ Netlifyデプロイ手順

### 概要
Unsplash（またはPexels）の公式APIを活用し、高画質な背景画像をランダムに取得してCSSの `background-image` にクロスフェード適用します。
APIアクセスキーをフロントエンドのJavaScriptに直接書き込まず、**Netlify Functions (`netlify/functions/random-background.js`)** を中継することで安全に秘匿しています。

- **動作確認デモページ**: `http://localhost:8089/background-demo.html` （Netlify本番では `https://{site}/background-demo`）
- **エンドポイント**: `/api/random-background?query=japan,nature&orientation=landscape`
- **フロントエンドモジュール**: [`js/random_background.js`](file:///c:/Users/user/Desktop/%E3%81%94%E7%B8%81%E3%82%AC%E3%83%BC%E3%83%AB/js/random_background.js)

### 環境変数名
| 環境変数名 | 説明 | 必須度 |
|---|---|---|
| `UNSPLASH_ACCESS_KEY` | Unsplash Developerでアプリ作成時に発行される「Access Key」 | 推奨 (第一優先) |
| `PEXELS_API_KEY` | Pexels APIキー（Unsplash未設定時またはエラー時の代替） | 任意 |

※ APIキー未設定時でも、厳選された高画質日本風景写真（Kyoto, Mt. Fuji等）が自動フォールバック表示されるため、エラーで画面が崩れることはありません。

### Netlify 本番環境での設定手順
1. [Netlify 管理画面](https://app.netlify.com/) にログインし、該当のサイトを選択します。
2. 左メニューの **Site configuration**（サイト設定）をクリックします。
3. **Environment variables**（環境変数）を選択し、**Add a variable**（変数を追加）をクリックします。
4. 以下の通り入力して保存します：
   - **Key**: `UNSPLASH_ACCESS_KEY`
   - **Value**: 発行されたUnsplashのAccess Key（例: `abc123xyz...`）
   - **Scope**: `All scopes`（FunctionsおよびBuildで利用可能）
5. サイトを再デプロイ（Trigger deploy）すると、本番環境でもNetlify Functions経由でセキュアにUnsplash写真が自動取得されます。

