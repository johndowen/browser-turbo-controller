import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function notifyOwner(message: string, ticket?: string): void {
  appendFileSync(
    join(homedir(), "factory-notifications.log"),
    `${new Date().toISOString()} ${message}\n`,
  );
  console.error(`notify: ${message}`);
  const custom = process.env.FACTORY_NOTIFY_CMD;
  if (custom) spawnSync(custom, [message], { shell: true, stdio: "ignore" });
  if (ticket) {
    try {
      execFileSync("gh", ["issue", "comment", ticket, "--body", message], {
        stdio: "ignore",
      });
    } catch {}
  }
}
