/** 監視対象の種別。connpass API のパラメータが変わる。 */
export type TargetType = "user" | "group";

/**
 * 監視対象 1 件。
 * - user  → connpass API を `nickname=<value>` で叩く
 * - group → connpass API を `subdomain=<value>` で叩く
 */
export interface Target {
  type: TargetType;
  value: string;
  /** Discord 通知の見出し用ラベル（任意）。未指定なら value を使う。 */
  label?: string;
  /**
   * 検知の基準日（任意, "YYYY-MM-DD"）。JST の暦日として解釈する。
   * 開催日（startedAt）がこの日の 0:00 JST より前のイベントは検知対象外
   * （通知も seen への記録もしない）。未指定なら全期間が対象。
   */
  minDate?: string;
}

/**
 * connpass API v2 のイベント 1 件（必要なフィールドのみ抽出した型）。
 * API は他にも多数のフィールドを返すが、本サービスで使うものだけ定義する。
 */
export interface ConnpassEvent {
  /** イベントの一意なID。新規判定のキーになる。 */
  id: number;
  title: string;
  url: string;
  /** ISO8601 形式の開催開始日時（例: "2026-07-01T19:00:00+09:00"）。 */
  startedAt: string | null;
  /** イベントのキャッチコピー（任意）。 */
  catchphrase: string | null;
}
