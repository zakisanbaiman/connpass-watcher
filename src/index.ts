import { fetchEvents, sleep } from "./connpass.js";
import { notify } from "./discord.js";
import { filterByMinDate } from "./filter.js";
import {
  filterNewEvents,
  isSeenEmpty,
  listTargets,
  markSeen,
} from "./store.js";
import type { Target } from "./types.js";

/** 対象間に空ける待機時間（ミリ秒）。レート制限対策で保守的に。 */
const INTER_REQUEST_DELAY_MS = 2500;

/** 1 つの監視対象を処理する。例外はここで握りつぶさず呼び出し側に伝える。 */
async function processTarget(target: Target): Promise<void> {
  const label = target.label ?? target.value;
  const fetched = await fetchEvents(target);

  // 基準日（minDate）より前のイベントは検知対象外。新規判定・初期化の
  // どちらより前にここで一度だけ除外し、対象外を seen に残さない。
  const events = filterByMinDate(target, fetched);
  const excluded = fetched.length - events.length;
  console.log(
    `[${label}] ${fetched.length}件取得` +
      (excluded > 0 ? `（基準日 ${target.minDate} より前 ${excluded}件を除外）` : ""),
  );

  // 初回（既知 Set が空）はサイレント初期化：通知せず記録だけ。
  // これをしないと既存イベント全部が「新規」になり通知が溢れる。
  if (await isSeenEmpty(target)) {
    await markSeen(target, events.map((e) => e.id));
    console.log(
      `[${label}] 初回のためサイレント初期化（${events.length}件を記録・通知なし）`,
    );
    return;
  }

  const newEvents = await filterNewEvents(target, events);
  if (newEvents.length === 0) {
    console.log(`[${label}] 新規イベントなし`);
    return;
  }

  await notify(target, newEvents);
  await markSeen(target, newEvents.map((e) => e.id));
  console.log(`[${label}] 新規${newEvents.length}件を通知・記録しました`);
}

async function main(): Promise<void> {
  const targets = await listTargets();
  if (targets.length === 0) {
    console.log(
      "監視対象が登録されていません。`npm run targets -- add user <nickname>` で追加してください。",
    );
    return;
  }
  console.log(`監視対象 ${targets.length}件を処理します`);

  let failures = 0;
  for (const [i, target] of targets.entries()) {
    try {
      await processTarget(target);
    } catch (err) {
      // 1 つの対象が失敗しても他は続行する。
      failures++;
      console.error(
        `[${target.label ?? target.value}] 処理に失敗:`,
        err instanceof Error ? err.message : err,
      );
    }
    // 最後の対象の後は待たない。
    if (i < targets.length - 1) await sleep(INTER_REQUEST_DELAY_MS);
  }

  console.log(`完了（成功 ${targets.length - failures} / ${targets.length}）`);
  // 一部でも失敗したら異常終了させ、GitHub Actions 上で気づけるようにする。
  if (failures > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("致命的エラー:", err);
  process.exit(1);
});
