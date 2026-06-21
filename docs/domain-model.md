# ドメインモデル

connpass-watcher の中核概念（監視対象・イベント・検知状態・通知）とその関係を表す。
実装（`src/types.ts`, `src/store.ts`）を出発点に、コードには明示的な型として現れない概念（既知イベント集合など）も概念として起こしている。

## クラス図

```mermaid
classDiagram
    class Target {
        +TargetType type
        +string value
        +string label
        +query() string
    }

    class TargetType {
        <<enumeration>>
        user
        group
    }

    class ConnpassEvent {
        +number id
        +string title
        +string url
        +string startedAt
        +string catchphrase
    }

    class SeenRecord {
        +Target target
        +Set~number~ eventIds
        +isEmpty() bool
        +contains(id) bool
    }

    class Notification {
        +Target target
        +ConnpassEvent[] newEvents
        +send() void
    }

    Target "1" --> "1" TargetType : has
    Target "1" --> "0..*" ConnpassEvent : monitors
    Target "1" --> "1" SeenRecord : tracks
    SeenRecord "1" o-- "0..*" ConnpassEvent : remembers ids of
    Notification "1" --> "1" Target : about
    Notification "1" --> "1..*" ConnpassEvent : reports
```

## エンティティ定義

### Target（監視対象）
監視する主催者を表す。connpass 上の単位は2種類あり、`type` によって叩く API パラメータが変わる。

| 属性 | 説明 |
|------|------|
| `type` | `user`（ユーザー）または `group`（グループ） |
| `value` | `user` なら nickname、`group` なら subdomain |
| `label` | Discord 通知の見出し用（任意。未指定なら `value`） |

- `user`  → connpass API を `nickname=<value>` で検索
- `group` → connpass API を `subdomain=<value>` で検索
- 永続化: Redis Hash `targets`、フィールド `<type>:<value>`

### ConnpassEvent（イベント）
connpass のイベント。API レスポンスから本サービスで使うフィールドのみを抽出した概念。

| 属性 | 説明 |
|------|------|
| `id` | イベントの一意ID。**新規判定のキー** |
| `title` | イベント名 |
| `url` | イベントページ URL |
| `startedAt` | 開催開始日時（ISO8601、未定なら null） |
| `catchphrase` | キャッチコピー（任意） |

### SeenRecord（既知イベント集合）
ある `Target` について「すでに検知済みのイベントID集合」を表す概念。コード上は型ではなく Redis Set `seen:<type>:<value>` として存在する。

- `isEmpty()` … 集合が空＝その対象を**まだ一度も処理していない（初回）**
- `contains(id)` … その ID を既知として記録済みか

### Notification（通知）
新規イベントを Discord に届ける行為を表す概念。1つの `Target` に対し、検知した新規 `ConnpassEvent` 群をまとめて通知する。

## 主要ビジネスルール

1. **新規イベントの定義**
   `Target` のイベントのうち、その `SeenRecord` に `id` が含まれないものが「新規」。
   > 新規 = 取得した ConnpassEvent 集合 − SeenRecord に記録済みの id

2. **サイレント初期化**
   `SeenRecord.isEmpty()` が真（初回）のときは、取得した全イベントを記録するだけで**通知しない**。
   既存イベントが一斉に「新規」として通知される事故を防ぐため。

3. **通知後の記録**
   通知した新規イベントの `id` は必ず `SeenRecord` に追記され、次回以降は新規扱いされない（重複通知の防止）。

4. **対象の独立性**
   各 `Target` は独立に処理され、`SeenRecord` も対象ごとに分かれる。1つの対象の取得失敗は他の対象に影響しない。

## 参考実装

- `src/types.ts` — `Target` / `TargetType` / `ConnpassEvent`
- `src/store.ts` — `SeenRecord`（Redis Set）と監視対象リスト（Redis Hash）の永続化
- `src/index.ts` — 新規判定・サイレント初期化・通知後記録のロジック
- `src/discord.ts` — `Notification` の送信
