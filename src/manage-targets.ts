import { addTarget, listTargets, removeTarget } from "./store.js";
import type { TargetType } from "./types.js";

const USAGE = `監視対象の管理 CLI

使い方:
  npm run targets -- add <user|group> <value> [label] [--min-date=YYYY-MM-DD]
                                                         対象を追加
  npm run targets -- list                                登録済み対象を一覧
  npm run targets -- remove <user|group> <value>         対象を削除

--min-date を付けると、その日（JST）より前に開催されるイベントは
通知対象外になる（過去イベントの通知を防ぐ）。省略時は全期間が対象。

例:
  npm run targets -- add user someuser "someuser さん"
  npm run targets -- add group somegroup "Python Japan" --min-date=2026-07-01
  npm run targets -- list
  npm run targets -- remove user someuser
`;

/** 第1引数が user / group のいずれかであることを検証する。 */
function parseType(raw: string | undefined): TargetType {
  if (raw === "user" || raw === "group") return raw;
  throw new Error(`type は "user" か "group" を指定してください（指定値: ${raw}）`);
}

/** "YYYY-MM-DD" 形式を検証して返す。不正なら throw。 */
function parseMinDate(raw: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new Error(`--min-date は YYYY-MM-DD 形式で指定してください（指定値: ${raw}）`);
  }
  // 月日の範囲も検証する（"2026-13-40" のような形だけ合う値を弾く）。
  const d = new Date(`${raw}T00:00:00+09:00`);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`--min-date が不正な日付です（指定値: ${raw}）`);
  }
  return raw;
}

async function main(): Promise<void> {
  // npm run targets -- add ... の "--" 以降が process.argv に渡る。
  const [command, ...rest] = process.argv.slice(2);

  switch (command) {
    case "add": {
      // --min-date=... は位置引数から分離して扱う（label との順序衝突を避ける）。
      const flags = rest.filter((a) => a.startsWith("--"));
      const positional = rest.filter((a) => !a.startsWith("--"));

      const type = parseType(positional[0]);
      const value = positional[1];
      if (!value) throw new Error("value を指定してください");
      const label = positional[2];

      const minDateFlag = flags.find((f) => f.startsWith("--min-date="));
      const minDate = minDateFlag
        ? parseMinDate(minDateFlag.slice("--min-date=".length))
        : undefined;

      await addTarget({ type, value, label, minDate });
      console.log(
        `追加しました: ${type}:${value}` +
          (label ? ` (${label})` : "") +
          (minDate ? ` [基準日 ${minDate} 以降]` : ""),
      );
      break;
    }
    case "list": {
      const targets = await listTargets();
      if (targets.length === 0) {
        console.log("登録済みの監視対象はありません");
        break;
      }
      console.log(`登録済み監視対象 ${targets.length}件:`);
      for (const t of targets) {
        console.log(
          `  - ${t.type}:${t.value}` +
            (t.label ? ` (${t.label})` : "") +
            (t.minDate ? ` [基準日 ${t.minDate} 以降]` : ""),
        );
      }
      break;
    }
    case "remove": {
      const type = parseType(rest[0]);
      const value = rest[1];
      if (!value) throw new Error("value を指定してください");
      await removeTarget({ type, value });
      console.log(`削除しました: ${type}:${value}`);
      break;
    }
    default:
      console.log(USAGE);
      // コマンド未指定や不正時は usage を出して異常終了。
      if (command !== undefined) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("エラー:", err instanceof Error ? err.message : err);
  process.exit(1);
});
