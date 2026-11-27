import { existsSync, readFileSync } from "node:fs";
import { settingsPath } from "../scripts/factory/link-settings.mjs";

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
  const file = settingsPath(".sandcastle/factory.env");
  return existsSync(file)
    ? settingFrom(readFileSync(file, "utf8"), key)
    : undefined;
}
