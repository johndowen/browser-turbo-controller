import { spawn } from "node:child_process";

export const INSTALL_TIMEOUT_MS = 300_000;
export const INSTALL_ARGS = [
  "install",
  "--frozen-lockfile",
  "--config.confirmModulesPurge=false",
];

export function installDeps({
  ticket,
  cwd = process.cwd(),
  command = "pnpm",
  args = INSTALL_ARGS,
  timeoutMs = INSTALL_TIMEOUT_MS,
  log = console.error,
  env,
}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      detached: true,
      stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, CI: "true", ...env },
    });
    let timedOut = false;
    let settled = false;
    const killGroup = () => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    };
    const timer = setTimeout(() => {
      timedOut = true;
      log(`install timed out for ticket #${ticket} after ${timeoutMs} ms`);
      killGroup();
    }, timeoutMs);
    const finish = (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killGroup();
      if (!timedOut && status !== 0) {
        log(`install failed for ticket #${ticket} (exit ${status})`);
      }
      resolve({ status: timedOut ? 1 : status, timedOut });
    };
    child.on("error", () => finish(1));
    child.on("close", (status) => finish(status ?? 1));
  });
}

if (process.argv[1]?.endsWith("install-deps.mjs")) {
  const result = await installDeps({ ticket: process.argv[2] ?? "unknown" });
  process.exit(result.status);
}
