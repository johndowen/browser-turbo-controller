import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { settingsPath } from "../scripts/factory/link-settings.mjs";
import { parseEnv } from "./preflight.ts";

const PORT_KEYS = ["PORT_CLIENT_ID", "PORT_CLIENT_SECRET"] as const;

const ENV_FILE = settingsPath(".sandcastle/.env");

export function reporterEnv(
  processEnv: Record<string, string | undefined>,
  envFile: string = ENV_FILE,
): Record<string, string | undefined> {
  const file = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8"))
    : {};
  const out: Record<string, string | undefined> = {};
  for (const key of PORT_KEYS) {
    out[key] = processEnv[key]?.trim() ? processEnv[key] : file[key];
  }
  return out;
}

export function portSendingLine(
  processEnv: Record<string, string | undefined>,
  envFile: string = ENV_FILE,
): string {
  const env = reporterEnv(processEnv, envFile);
  return PORT_KEYS.every((k) => env[k]?.trim())
    ? "port sending: on"
    : "port sending: off (set PORT_CLIENT_ID and PORT_CLIENT_SECRET in .sandcastle/.env)";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(portSendingLine(process.env));
}
