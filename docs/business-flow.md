# 業務フロー

1 日 1 回のポーリングから新規イベント通知までの処理手順を、分岐・リトライ・失敗隔離を含めて表す。実装（`src/index.ts`, `src/connpass.ts`, `src/filter.ts`, `.github/workflows/check.yml`）に準拠する。

特に運用・障害対応で押さえたい分岐は次の 4 つ:

- **サイレント初期化** — 初回（既知 Set が空）は通知せず記録だけして通知洪水を防ぐ
- **新規有無の分岐** — 既知でないイベントだけを通知・記録する
- **429 指数バックオフ** — レート制限時は待ってリトライし、尽きたらその対象だけ諦める
- **対象ごとの失敗隔離** — 1 対象が失敗しても他の対象は処理を続け、最後に異常終了で気づかせる

## 全体フロー

```mermaid
flowchart TD
    start([GitHub Actions cron: 毎日 JST 7:00]) --> env{環境変数は揃っているか?}
    env -- 不足 --> envErr[エラー出力して異常終了] --> exitErr([exit 1])
    env -- OK --> list[Redis から監視対象リストを取得]
    list --> empty{対象は 1 件以上?}
    empty -- 0 件 --> emptyLog[ログ出力して正常終了] --> exitOk([exit 0])
    empty -- 1 件以上 --> loopStart[各対象についてループ]

    loopStart --> proc[[対象を処理（下図 processTarget）]]
    proc -->|成功| next
    proc -->|例外| isolate[失敗を記録し<br/>この対象はスキップ<br/>※他対象は継続] --> next

    next{次の対象がある?}
    next -- あり --> wait[2.5 秒待機<br/>レート制限対策] --> proc
    next -- なし --> summary[サマリをログ出力<br/>成功 N / 全 M 件]

    summary --> anyFail{失敗が 1 件でもある?}
    anyFail -- あり --> exitFail([exit 1])
    anyFail -- なし --> exitDone([exit 0])
```

## 対象 1 件の処理（processTarget）

```mermaid
flowchart TD
    fetch[connpass API でイベント取得] --> rate{HTTP ステータス}
    rate -- 429 かつ リトライ残あり --> backoff[指数バックオフで待機<br/>5s → 10s → 20s（最大 3 回）] --> fetch
    rate -- 429 かつ リトライ尽きた --> throw[例外を投げる<br/>＝この対象はスキップ]
    rate -- その他のエラー --> throw
    rate -- 200 OK --> mindate[基準日フィルタ<br/>started_at が minDate 0:00 JST 以降のみ残す<br/>日時未定 null は除外]

    mindate --> seen{既知 Set は空か?<br/>＝初回実行か}
    seen -- 空（初回） --> init[サイレント初期化<br/>取得分を seen に記録・通知なし] --> done([完了])
    seen -- 空でない --> diff[既知でない＝新規イベントを抽出]

    diff --> hasNew{新規はあるか?}
    hasNew -- なし --> noop[何もしない] --> done
    hasNew -- あり --> notify[Discord Webhook に通知<br/>embed 10 件ごとに分割送信] --> mark[新規 ID を seen に記録] --> done
```

> 基準日フィルタは初回・2 回目以降のどちらより前に一度だけ適用する。基準日（`minDate`）より前のイベントは通知も `seen` への記録もしない。`minDate` 未設定の対象は全期間が対象。

## 429 リトライのシーケンス

レート制限に当たったときの connpass API とのやり取りを時間軸で表す。

```mermaid
sequenceDiagram
    participant W as connpass-watcher
    participant A as connpass API

    W->>A: GET /events （X-API-Key, User-Agent）
    A-->>W: 429 Too Many Requests
    Note over W: 5 秒待機（1 回目）
    W->>A: リトライ
    A-->>W: 429 Too Many Requests
    Note over W: 10 秒待機（2 回目）
    W->>A: リトライ
    A-->>W: 200 OK + events
    Note over W: 取得成功 → 後続処理へ

    Note over W,A: 3 回目（20 秒待機）でも 429 なら<br/>例外を投げ、この対象だけスキップ
```

## 各ステップと実装の対応

| ステップ | 実装箇所 |
|----------|----------|
| cron スケジュール（JST 7:00 = UTC 22:00） | `.github/workflows/check.yml` |
| 環境変数の検証 | `src/config.ts`（`requireEnv`） |
| 監視対象リスト取得 / 0 件判定 | `src/index.ts`（`main` 冒頭, `listTargets`） |
| 対象ループ・2.5 秒待機・失敗隔離・サマリ・exit code | `src/index.ts`（`main`） |
| イベント取得・429 指数バックオフ | `src/connpass.ts`（`fetchEvents`） |
| 基準日フィルタ | `src/filter.ts`（`filterByMinDate`） |
| 初期化分岐・新規抽出・記録 | `src/index.ts`（`processTarget`）, `src/store.ts` |
| Discord 通知（分割送信） | `src/discord.ts`（`notify`） |

## 関連ドキュメント

- [ドメインモデル](domain-model.md) — 中核概念（監視対象・イベント・検知状態）とビジネスルール
