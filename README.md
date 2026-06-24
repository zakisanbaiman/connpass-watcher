# connpass-watcher

![License](https://img.shields.io/badge/license-MIT-blue)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub%20Actions-cron-2088FF?logo=githubactions&logoColor=white)

connpass の特定主催者（ユーザー / グループ）が新しくイベントを公開したら **Discord に通知**するサービス。

GitHub Actions の cron で 1 日 1 回 connpass API をポーリングし、前回までに見たことのないイベント（新規）だけを検知して Discord Webhook に通知する。

## 特徴

- 🔔 **新規イベントだけを通知** — 既知イベントは Upstash Redis で記録し、重複通知しない
- 🤫 **サイレント初期化** — 初回は既存イベントを記録するだけで通知せず、登録直後の通知洪水を防ぐ
- 🔐 **秘密情報をリポジトリに残さない** — APIキー・Webhook URL は GitHub Secrets、主催者IDは Redis に分離
- ⚙️ **サーバーレス運用** — GitHub Actions の cron だけで動き、常駐サーバー不要（無料枠で完結）
- 🧩 **ユーザー / グループ両対応** — connpass の2種類の主催者単位を同じ仕組みで監視

## 技術スタック

| 領域 | 採用技術 |
|------|----------|
| 言語 | TypeScript（Node.js 20+, ESM, `tsx` で直接実行） |
| 外部API | connpass API v2 / Discord Webhook |
| 永続化 | Upstash Redis（REST、状態と監視対象リスト） |
| 実行基盤 | GitHub Actions（cron / 手動実行） |

## 仕組み

```
GitHub Actions (cron 1日1回)
   └─ npm run start
        ├─ Upstash Redis から監視対象リストを取得
        ├─ 各対象を connpass API v2 で検索（nickname / subdomain）
        ├─ Redis に未記録の event_id を「新規」と判定
        ├─ 新規があれば Discord Webhook に通知
        └─ 記録（次回以降は通知しない）
```

- **状態・監視対象リストは Upstash Redis** に保存（リポジトリには秘密も主催者IDも一切残さない）
- 初回実行はサイレント初期化（既存イベントを記録するだけで通知しない）

## データの配置

| データ | 保存先 |
|--------|--------|
| connpass APIキー / Discord Webhook URL / Upstash 接続情報 | GitHub Secrets（ローカルは `.env`） |
| 監視対象リスト（主催者の type/value/label） | Upstash Redis |
| 既知イベントID（状態） | Upstash Redis |

## セットアップ

### 1. 必要なもの

- connpass API キー（[公式に申請](https://help.connpass.com/api/)して取得）
- Discord チャンネルの Webhook URL
- Upstash Redis データベース（無料枠で可）

### 2. ローカルで動かす

```bash
npm install
cp .env.example .env   # 4つの値を埋める
```

`.env`:

```
CONNPASS_API_KEY=...
DISCORD_WEBHOOK_URL=...
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

監視対象を登録（主催者IDはここで Redis に入る。コードには残らない）:

```bash
# ユーザー（connpass.com/user/<nickname>/ の nickname）
npm run targets -- add user someuser "someuser さん"

# グループ（<subdomain>.connpass.com の subdomain）
npm run targets -- add group somegroup "Python Japan"

# 基準日（MIN）を指定（その日より前に開催されるイベントは通知しない）
npm run targets -- add group somegroup "Python Japan" --min-date=2026-07-01

# 一覧 / 削除
npm run targets -- list
npm run targets -- remove user someuser
```

#### 基準日（MIN）による絞り込み

`--min-date=YYYY-MM-DD` を付けると、**開催日がその日（JST 0:00）より前のイベントは検知・通知の対象外**になる。過去のイベントが「新規」として通知に流れるのを防ぐためのもの。

- 基準は **イベントの開催日（`started_at`）**。例: `--min-date=2026-07-01` なら 2026-06-30 以前に開催のイベントは無視する（当日 0:00 ちょうどは対象）
- 監視対象ごとに設定でき、保存先は Redis（`npm run targets -- list` で確認できる）
- 省略時は全期間が対象（従来どおり）
- 開催日未定（`started_at` が null）のイベントは対象外として扱う
- 基準日より前のイベントは既知イベント（`seen`）にも記録されない

実行:

```bash
npm run start
```

- 初回: 「サイレント初期化（N件記録・通知なし）」と出れば成功
- 2 回目以降: 新規がなければ「新規イベントなし」

### 3. GitHub Actions で自動化

リポジトリの **Settings → Secrets and variables → Actions** に 4 つの Secret を登録:

- `CONNPASS_API_KEY`
- `DISCORD_WEBHOOK_URL`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

> 監視対象リストは Secrets ではなく Redis に入れる（上記 `npm run targets` で登録）。

Actions タブの「connpass イベント検知」ワークフローを `Run workflow`（手動実行）で動作確認したら、以降は毎日 JST 7:00 に自動実行される。

## connpass API 利用上の注意

- API v2 は `X-API-Key` と **`User-Agent` ヘッダーが必須**
- レート制限の具体値は公式非公開 → 対象間に 2.5 秒待機、429 は指数バックオフでリトライ
- `nickname` 検索は「そのユーザーが参加登録したイベント」が対象（主催者は通常自分のイベントに参加登録しているため実用上拾える）

## スクリプト

| コマンド | 説明 |
|----------|------|
| `npm run start` | 検知＋通知の本体 |
| `npm run targets -- <add\|list\|remove> ...` | 監視対象の管理 |
| `npm run build` | TypeScript 型チェック |

## 設計ドキュメント

- [ドメインモデル](docs/domain-model.md) — 中核概念（監視対象・イベント・検知状態）とビジネスルール
- [業務フロー](docs/business-flow.md) — cron 起動から通知・記録までの処理手順（初期化・新規判定・429 リトライ・失敗隔離の分岐）

## ライセンス

[MIT](LICENSE)
