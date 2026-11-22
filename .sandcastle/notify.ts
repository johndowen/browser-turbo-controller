import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type Platform = "wsl" | "macos" | "linux";

export type Sender = {
  command: string;
  args: string[];
};

export function detectPlatform(
  platform: string,
  env: Record<string, string | undefined>,
  procVersion: string,
): Platform {
  if (platform === "darwin") return "macos";
  if (env.WSL_DISTRO_NAME || /microsoft/i.test(procVersion)) return "wsl";
  return "linux";
}

export function senderFor(platform: Platform, message: string): Sender {
  if (platform === "macos") {
    const text = message.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return {
      command: "osascript",
      args: ["-e", `display notification "${text}" with title "Factory"`],
    };
  }
  if (platform === "wsl") {
    const text = message.replace(/'/g, "''");
    return {
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-Command",
        `Add-Type -AssemblyName System.Windows.Forms; $n = New-Object System.Windows.Forms.NotifyIcon; $n.Icon = [System.Drawing.SystemIcons]::Information; $n.Visible = $true; $n.ShowBalloonTip(15000, 'Factory', '${text}', 'Info'); Start-Sleep -Seconds 1`,
      ],
    };
  }
  return { command: "notify-send", args: ["Factory", message] };
}

const TOKEN_SHAPES = [
  /\b(?:gh[pousr]_|github_pat_|sk-|xox[abprs]-)[A-Za-z0-9_-]{8,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b[A-Za-z0-9_]*(?:TOKEN|SECRET|KEY|PASSWORD)[A-Za-z0-9_]*\s*[=:]\s*\S+/gi,
];

export function redact(
  message: string,
  env: Record<string, string | undefined> = process.env,
): string {
  let out = message;
  for (const [name, value] of Object.entries(env)) {
    if (value && value.length >= 6 && /TOKEN|SECRET|KEY|PASSWORD/i.test(name)) {
      out = out.split(value).join("[hidden]");
    }
  }
  for (const shape of TOKEN_SHAPES) out = out.replace(shape, "[hidden]");
  return out;
}

export type NotifyDeps = {
  platform: Platform;
  env: Record<string, string | undefined>;
  send: (sender: Sender) => boolean;
  appendLog: (line: string) => void;
  commentOn: (ticket: string, body: string) => void;
  now: () => Date;
};

export function notifyWith(
  message: string,
  ticket: string | undefined,
  deps: NotifyDeps,
): { sent: boolean; message: string } {
  const clean = redact(message, deps.env)
    .replace(/\s*\n\s*/g, " ")
    .trim();
  deps.appendLog(`${deps.now().toISOString()} ${clean}`);
  const custom = deps.env.FACTORY_NOTIFY_CMD;
  let sent = false;
  try {
    sent = custom
      ? deps.send({ command: custom, args: [clean] })
      : deps.send(senderFor(deps.platform, clean));
  } catch {
    sent = false;
  }
  if (ticket) {
    try {
      deps.commentOn(ticket, clean);
    } catch {}
  }
  return { sent, message: clean };
}

function home(): string {
  return process.env.HOME ?? homedir();
}

export function notificationsLog(): string {
  return join(home(), "factory-notifications.log");
}

export function latestRunLog(): string | undefined {
  const dir = home();
  const logs = readdirSync(dir)
    .filter((f) => /^sandcastle-run-.*\.log$/.test(f))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return logs[0];
}

export function lastNotification(): string | undefined {
  const file = notificationsLog();
  if (!existsSync(file)) return undefined;
  const lines = readFileSync(file, "utf8").trim().split("\n");
  return lines[lines.length - 1] || undefined;
}

export function notifyOwner(
  message: string,
  ticket?: string,
  overrides: Partial<NotifyDeps> = {},
): { sent: boolean; message: string } {
  const procVersion = existsSync("/proc/version")
    ? readFileSync("/proc/version", "utf8")
    : "";
  const result = notifyWith(message, ticket, {
    platform: detectPlatform(process.platform, process.env, procVersion),
    env: process.env,
    send: (sender) => {
      const run = spawnSync(sender.command, sender.args, {
        stdio: "ignore",
        shell: sender.command === process.env.FACTORY_NOTIFY_CMD,
        timeout: 20000,
      });
      return run.status === 0;
    },
    appendLog: (line) => {
      appendFileSync(notificationsLog(), `${line}\n`);
      const run = latestRunLog();
      if (run) appendFileSync(run, `notify: ${line}\n`);
    },
    commentOn: (id, body) => {
      execFileSync("gh", ["issue", "comment", id, "--body", body], {
        stdio: "ignore",
      });
    },
    now: () => new Date(),
    ...overrides,
  });
  console.error(
    `notify: ${result.message}${result.sent ? "" : " (no desktop notification could be sent)"}`,
  );
  return result;
}

if (process.argv[1]?.endsWith("notify.ts")) {
  if (process.argv.includes("--last")) {
    const last = lastNotification();
    if (last) console.log(`NEEDS YOU: ${last}`);
  } else {
    const message = process.argv.slice(2).join(" ");
    if (message) notifyOwner(message);
  }
}
