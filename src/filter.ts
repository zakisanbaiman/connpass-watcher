import type { ConnpassEvent, Target } from "./types.js";

/** "YYYY-MM-DD" を JST 0:00 のエポックミリ秒に変換する。不正な形式なら null。 */
function minDateToEpoch(minDate: string): number | null {
  // 厳密に YYYY-MM-DD だけ受け付ける（"2026-7-1" や余計な文字列を弾く）。
  if (!/^\d{4}-\d{2}-\d{2}$/.test(minDate)) return null;
  // JST の暦日 0:00 として解釈するため、明示的に +09:00 を付けてパースする。
  const epoch = new Date(`${minDate}T00:00:00+09:00`).getTime();
  return Number.isNaN(epoch) ? null : epoch;
}

/**
 * 監視対象の基準日（minDate）より前に開催されるイベントを除外する。
 *
 * - 開催日（startedAt）が minDate(JST 0:00) 以降のものだけ残す。
 * - startedAt が null（開催日未定）のイベントは除外する。
 *   基準日との大小を判定できない以上、「過去を絶対に通さない」という
 *   このフィルタの保証を優先し、不明なものは弾く（fail-safe）。
 * - minDate 未設定、または不正な形式のときはフィルタせず全件返す。
 *
 * このフィルタは新規判定（filterNewEvents）より前に適用すること。
 * 対象外イベントは seen にも記録せず、状態を一切持たせない。
 */
export function filterByMinDate(
  target: Target,
  events: ConnpassEvent[],
): ConnpassEvent[] {
  if (!target.minDate) return events;
  const min = minDateToEpoch(target.minDate);
  if (min === null) {
    console.warn(
      `  [${target.label ?? target.value}] 基準日の形式が不正なため無視します: "${target.minDate}"`,
    );
    return events;
  }

  return events.filter((e) => {
    if (!e.startedAt) return false; // 開催日未定は除外
    const t = new Date(e.startedAt).getTime();
    if (Number.isNaN(t)) return false; // パース不能も安全側で除外
    return t >= min;
  });
}
