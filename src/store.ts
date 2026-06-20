import { Redis } from "@upstash/redis";
import type { ConnpassEvent, Target, TargetType } from "./types.js";

// Redis.fromEnv() が UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN を読む。
// config.ts 側で存在チェック済みなのでここでは欠落しない前提。
const redis = Redis.fromEnv();

/** 監視対象リストを保持する Redis Hash のキー。 */
const TARGETS_KEY = "targets";

/** 監視対象 1 件を Hash のフィールド名（= 一意キー）に変換する。 */
function targetField(target: Pick<Target, "type" | "value">): string {
  return `${target.type}:${target.value}`;
}

/** 既知イベントID を保持する Redis Set のキー（対象ごと）。 */
function seenKey(target: Pick<Target, "type" | "value">): string {
  return `seen:${target.type}:${target.value}`;
}

// ───────────────────────── 監視対象リスト ─────────────────────────

/** Redis に登録された全監視対象を取得する。 */
export async function listTargets(): Promise<Target[]> {
  // Hash の値は { label } を JSON 化して入れている。
  const hash = await redis.hgetall<Record<string, { label?: string }>>(
    TARGETS_KEY,
  );
  if (!hash) return [];

  return Object.entries(hash).map(([field, meta]) => {
    const [type, ...rest] = field.split(":");
    return {
      type: type as TargetType,
      // value 自体に ":" が含まれても壊れないよう join で復元する。
      value: rest.join(":"),
      label: meta?.label,
    };
  });
}

/** 監視対象を追加する（既存なら label を上書き）。 */
export async function addTarget(target: Target): Promise<void> {
  await redis.hset(TARGETS_KEY, {
    [targetField(target)]: { label: target.label },
  });
}

/** 監視対象を削除し、対応する既知イベントID も合わせて消す。 */
export async function removeTarget(
  target: Pick<Target, "type" | "value">,
): Promise<void> {
  await redis.hdel(TARGETS_KEY, targetField(target));
  await redis.del(seenKey(target));
}

// ───────────────────────── 既知イベントID（状態） ─────────────────────────

/** その対象の既知イベント Set が空か（= 初回実行か）を判定する。 */
export async function isSeenEmpty(target: Target): Promise<boolean> {
  const size = await redis.scard(seenKey(target));
  return size === 0;
}

/** 取得イベントのうち、まだ Redis に記録されていない（新規）ものだけ返す。 */
export async function filterNewEvents(
  target: Target,
  events: ConnpassEvent[],
): Promise<ConnpassEvent[]> {
  if (events.length === 0) return [];
  const known = new Set(await redis.smembers(seenKey(target)));
  return events.filter((e) => !known.has(String(e.id)));
}

/** イベントID を既知として記録する。 */
export async function markSeen(
  target: Target,
  eventIds: number[],
): Promise<void> {
  const [first, ...rest] = eventIds.map(String);
  if (first === undefined) return;
  await redis.sadd(seenKey(target), first, ...rest);
}
