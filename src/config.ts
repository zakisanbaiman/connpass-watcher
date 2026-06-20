import "dotenv/config";

/**
 * 環境変数を読み込み、必須項目が揃っているか検証する。
 * 不足があれば、どの変数が足りないかを明示して即座に終了する
 * （実行の途中で分かりにくいエラーになるのを防ぐ）。
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(
      `環境変数 ${name} が設定されていません。.env または GitHub Secrets を確認してください。`,
    );
  }
  return value;
}

export const config = {
  connpassApiKey: requireEnv("CONNPASS_API_KEY"),
  discordWebhookUrl: requireEnv("DISCORD_WEBHOOK_URL"),
  // Upstash の接続情報は @upstash/redis の Redis.fromEnv() が
  // UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN を直接読むが、
  // 早期に分かりやすいエラーを出すためここでも存在チェックする。
  upstashUrl: requireEnv("UPSTASH_REDIS_REST_URL"),
  upstashToken: requireEnv("UPSTASH_REDIS_REST_TOKEN"),
} as const;

/** connpass API に送る User-Agent。connpass API v2 は User-Agent 必須。 */
export const USER_AGENT = "connpass-watcher/1.0";
