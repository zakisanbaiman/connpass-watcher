import { config, USER_AGENT } from "./config.js";
import type { ConnpassEvent, Target } from "./types.js";

const API_ENDPOINT = "https://connpass.com/api/v2/events/";

/** 指定ミリ秒だけ待機する。 */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 監視対象から connpass API の検索クエリパラメータを組み立てる。 */
function buildQuery(target: Target): URLSearchParams {
  const params = new URLSearchParams();
  // user は nickname、group は subdomain でフィルタする。
  if (target.type === "user") {
    params.set("nickname", target.value);
  } else {
    params.set("subdomain", target.value);
  }
  params.set("count", "50"); // 1 回に取得する最大件数
  // order=2 は「開催日時の降順」（実 API で確認済み: 2=降順 / 1,3=新着順系）。
  // 新しい開催日のイベントが先頭に来るので、count で打ち切られても直近の
  // イベントを優先的に取得でき、新規検知に都合がよい。
  params.set("order", "2");
  return params;
}

/**
 * connpass API v2 のレスポンス（必要部分のみ）。
 * 実際のレスポンスは多数のフィールドを持つが、ここでは使う分だけ型付けする。
 */
interface RawEventsResponse {
  events?: Array<{
    id?: number;
    title?: string;
    url?: string;
    started_at?: string | null;
    catch?: string | null;
  }>;
}

/** 生レスポンスを内部の ConnpassEvent 型へマッピングする。 */
function mapEvents(raw: RawEventsResponse): ConnpassEvent[] {
  const events = raw.events ?? [];
  return events
    .filter((e): e is { id: number } & typeof e => typeof e.id === "number")
    .map((e) => ({
      id: e.id,
      title: e.title ?? "(タイトル不明)",
      url: e.url ?? `https://connpass.com/event/${e.id}/`,
      startedAt: e.started_at ?? null,
      catchphrase: e.catch ?? null,
    }));
}

/**
 * 指定した監視対象のイベント一覧を connpass API から取得する。
 *
 * レート制限の具体値は公式非公開のため保守的に扱う:
 * - 429 が返ったら指数バックオフでリトライ（5s → 10s → 20s、最大 3 回）
 * - それ以外の HTTP エラーは throw（呼び出し側でその対象だけスキップする）
 */
export async function fetchEvents(target: Target): Promise<ConnpassEvent[]> {
  const url = `${API_ENDPOINT}?${buildQuery(target).toString()}`;
  const maxRetries = 3;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(url, {
      headers: {
        "X-API-Key": config.connpassApiKey,
        "User-Agent": USER_AGENT,
      },
    });

    if (res.ok) {
      const raw = (await res.json()) as RawEventsResponse;
      return mapEvents(raw);
    }

    if (res.status === 429 && attempt < maxRetries) {
      const waitMs = 5000 * 2 ** attempt; // 5s, 10s, 20s
      console.warn(
        `  [429] レート制限。${waitMs / 1000}秒待機してリトライ (${attempt + 1}/${maxRetries})`,
      );
      await sleep(waitMs);
      continue;
    }

    throw new Error(
      `connpass API エラー: ${res.status} ${res.statusText}（対象: ${target.type}:${target.value}）`,
    );
  }

  // ループは return / throw で必ず抜けるが、型の網羅性のため。
  throw new Error("到達しないはずのコードに到達しました");
}
