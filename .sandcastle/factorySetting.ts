import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function settingFrom(text: string, key: string): string | undefined {
  const line = text.split(/\r?\n/).find((l) => l.trim().startsWith(`${key}=`));
  if (!line) return undefined;
  return line
    .trim()
    .slice(key.length + 1)
    .trim()
    .replace(/^(["'])(.*)\1$/, "$2");
}

export function factorySetting(key: string): string | undefined {
  if (process.env[key] !== undefined) return process.env[key];
  const file = fileURLToPath(new URL("factory.env", import.meta.url));
  return existsSync(file)
    ? settingFrom(readFileSync(file, "utf8"), key)
    : undefined;
}
