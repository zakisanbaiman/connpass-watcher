import { addTarget, listTargets, removeTarget } from "./store.js";
import type { TargetType } from "./types.js";

const USAGE = `監視対象の管理 CLI

使い方:
  npm run targets -- add <user|group> <value> [label]   対象を追加
  npm run targets -- list                                登録済み対象を一覧
  npm run targets -- remove <user|group> <value>         対象を削除

例:
  npm run targets -- add user digital24s "digital24s さん"
  npm run targets -- add group pythonjp "Python Japan"
  npm run targets -- list
  npm run targets -- remove user digital24s
`;

/** 第1引数が user / group のいずれかであることを検証する。 */
function parseType(raw: string | undefined): TargetType {
  if (raw === "user" || raw === "group") return raw;
  throw new Error(`type は "user" か "group" を指定してください（指定値: ${raw}）`);
}

async function main(): Promise<void> {
  // npm run targets -- add ... の "--" 以降が process.argv に渡る。
  const [command, ...rest] = process.argv.slice(2);

  switch (command) {
    case "add": {
      const type = parseType(rest[0]);
      const value = rest[1];
      if (!value) throw new Error("value を指定してください");
      const label = rest[2];
      await addTarget({ type, value, label });
      console.log(`追加しました: ${type}:${value}${label ? ` (${label})` : ""}`);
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
        console.log(`  - ${t.type}:${t.value}${t.label ? ` (${t.label})` : ""}`);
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
