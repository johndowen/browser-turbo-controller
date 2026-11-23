import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const UNIT_NAME = "factory-supervisor.service";
export const WATCHDOG_SECONDS = 600;
const CRON_MARK = "factory.mjs launch --resume";

export function unitPath(home = homedir()) {
  return join(home, ".config", "systemd", "user", UNIT_NAME);
}

export function unitText(root) {
  return `[Unit]
Description=Factory supervisor for ${root}

[Service]
Type=notify
NotifyAccess=all
WorkingDirectory=${root}
ExecStart=/usr/bin/env pnpm run supervise
Restart=always
RestartSec=30
WatchdogSec=${WATCHDOG_SECONDS}

[Install]
WantedBy=default.target
`;
}

function dropCron(run) {
  const current = run("crontab", ["-l"]);
  const lines = (current.stdout ?? "").split("\n").filter(Boolean);
  const kept = lines.filter((l) => !l.includes(CRON_MARK));
  if (kept.length === lines.length) return false;
  run("crontab", ["-"], { input: kept.length ? `${kept.join("\n")}\n` : "" });
  return true;
}

export function installKeeper({ root, home = homedir(), run }) {
  const path = unitPath(home);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, unitText(root));
  run("systemctl", ["--user", "daemon-reload"]);
  run("systemctl", ["--user", "enable", "--now", UNIT_NAME]);
  const cronRemoved = dropCron(run);
  return { path, cronRemoved };
}

export function removeKeeper({ home = homedir(), run }) {
  run("systemctl", ["--user", "disable", "--now", UNIT_NAME]);
  rmSync(unitPath(home), { force: true });
  run("systemctl", ["--user", "daemon-reload"]);
}
