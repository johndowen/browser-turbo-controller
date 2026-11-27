import { existsSync, readFileSync } from "node:fs";

export function portDirOf(settings) {
  return settings?.port?.dir ?? "port";
}

export const portDir = () =>
  portDirOf(
    existsSync("factory.settings.json")
      ? JSON.parse(readFileSync("factory.settings.json", "utf8"))
      : {},
  );
