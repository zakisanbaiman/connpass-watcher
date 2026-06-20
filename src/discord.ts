import { config } from "./config.js";
import type { ConnpassEvent, Target } from "./types.js";

/** Discord の 1 メッセージあたり embed 上限。 */
const MAX_EMBEDS_PER_MESSAGE = 10;

/** ISO8601 の開催日時を日本語の読みやすい表記にする。 */
function formatDate(startedAt: string | null): string {
  if (!startedAt) return "日時未定";
  const d = new Date(startedAt);
  if (Number.isNaN(d.getTime())) return startedAt;
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tokyo",
  }).format(d);
}

/** イベント 1 件を Discord の embed 形式に変換する。 */
function toEmbed(event: ConnpassEvent) {
  return {
    title: event.title,
    url: event.url,
    description: event.catchphrase ?? undefined,
    color: 0x00b4a0, // connpass のテーマカラー寄りの青緑
    fields: [{ name: "開催日時", value: formatDate(event.startedAt), inline: true }],
  };
}

/** 配列を指定サイズごとのチャンクに分割する。 */
function chunk<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

/**
 * 新規イベントを Discord Webhook に通知する。
 * embed は 1 メッセージ 10 件までなので、超える場合は分割送信する。
 */
export async function notify(
  target: Target,
  events: ConnpassEvent[],
): Promise<void> {
  if (events.length === 0) return;
  const label = target.label ?? target.value;

  for (const group of chunk(events, MAX_EMBEDS_PER_MESSAGE)) {
    const res = await fetch(config.discordWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `🔔 **${label}** の新しいイベントを検知しました（${events.length}件）`,
        embeds: group.map(toEmbed),
      }),
    });

    if (!res.ok) {
      throw new Error(
        `Discord 通知に失敗: ${res.status} ${res.statusText}`,
      );
    }
  }
}
