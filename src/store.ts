// Redis.fromEnv() より前に .env を読み込む必要がある。
// このモジュールは config.ts を経由しない CLI からも import されるため、
// ここで明示的に dotenv を読み込む（import の評価順で fromEnv より先に走る）。
import "dotenv/config";
import { Redis } from "@upstash/redis";
import type { ConnpassEvent, Target, TargetType } from "./types.js";

// Redis.fromEnv() が UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN を読む。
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
  // Hash の値は { label, minDate } を JSON 化して入れている。
  const hash = await redis.hgetall<
    Record<string, { label?: string; minDate?: string }>
  >(TARGETS_KEY);
  if (!hash) return [];

  return Object.entries(hash).map(([field, meta]) => {
    const [type, ...rest] = field.split(":");
    return {
      type: type as TargetType,
      // value 自体に ":" が含まれても壊れないよう join で復元する。
      value: rest.join(":"),
      label: meta?.label,
      minDate: meta?.minDate,
    };
  });
}

/** 監視対象を追加する（既存なら label / minDate を上書き）。 */
export async function addTarget(target: Target): Promise<void> {
  await redis.hset(TARGETS_KEY, {
    // undefined のキーは JSON 化時に消えるため、未指定なら保存されない。
    [targetField(target)]: { label: target.label, minDate: target.minDate },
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
  // @upstash/redis は "336426" のような数値文字列を number に自動変換して返す。
  // 保存側は String 化しているため、照合前に必ず String へ正規化して型を揃える。
  const members = await redis.smembers(seenKey(target));
  const known = new Set(members.map((m) => String(m)));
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
