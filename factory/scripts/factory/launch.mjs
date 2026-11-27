import { spawn } from "node:child_process";
import { closeSync, openSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { factoryRel } from "../packageRoot.mjs";
import { installKeeper, removeKeeper } from "./keeper.mjs";
import {
  cloneDir,
  currentBranch,
  latestLog,
  loopPids,
  pnpmCommand,
  pnpmRun,
  sandboxKind,
  sh,
} from "./lib.mjs";
import { factoryVerdict, logSlug } from "./verdict.mjs";

const stamp = () =>
  new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\..*/, "")
    .replace("T", "-");

function installSupervision(root, print, out) {
  const entry = `@reboot cd ${root} && ${process.execPath} ${factoryRel("scripts/factory/factory.mjs")} launch --resume >/dev/null 2>&1`;
  if (print) {
    out(entry);
    return { ok: true, data: { entry } };
  }
  const current = sh("crontab", ["-l"]).stdout.split("\n");
  const kept = current.filter(
    (l) => l && !l.includes("factory.mjs launch --resume"),
  );
  const written = sh("crontab", ["-"], {
    input: `${[...kept, entry].join("\n")}\n`,
  });
  if (!written.ok)
    return { ok: false, error: `crontab failed: ${written.stderr}` };
  out(`supervision resumes after a reboot: ${entry}`);
  return { ok: true, data: { entry } };
}

export async function launch({ args, out }) {
  const root = cloneDir();
  if (args.includes("--install-keeper")) {
    const done = installKeeper({ root, run: sh });
    out(`keeper installed: ${done.path}`);
    if (done.cronRemoved) out("old @reboot cron entry removed");
    return { ok: true, data: done };
  }
  if (args.includes("--remove-keeper")) {
    removeKeeper({ run: sh });
    out("keeper removed");
    return { ok: true, data: {} };
  }
  if (args.includes("--install-supervision")) {
    return installSupervision(root, args.includes("--print"), out);
  }
  sh("corepack", ["enable"]);
  const install = pnpmRun(root, ["install", "--frozen-lockfile"]);
  if (!install.ok) {
    return {
      ok: false,
      error: `pnpm install failed: ${install.stderr.split("\n").at(-1)}. Run: corepack enable pnpm`,
    };
  }
  if (args.includes("--resume")) {
    while (sandboxKind(root) === "docker" && !sh("docker", ["info"]).ok) {
      await new Promise((r) => setTimeout(r, 10000));
    }
    if (loopPids(root).length > 0)
      return { ok: true, data: { resumed: false } };
  }
  const branch = currentBranch(root);
  const log = join(
    homedir(),
    `sandcastle-run-${logSlug(branch)}-${stamp()}.log`,
  );
  const fd = openSync(log, "a");
  const [command, ...lead] = pnpmCommand();
  const run = [...lead, "run", "supervise"];
  const [program, programArgs] =
    process.platform === "darwin"
      ? ["caffeinate", ["-i", command, ...run]]
      : [command, run];
  const child = spawn(program, programArgs, {
    cwd: root,
    detached: true,
    stdio: ["ignore", fd, fd],
  });
  child.unref();
  closeSync(fd);
  await new Promise((r) =>
    setTimeout(r, Number(process.env.FACTORY_LAUNCH_WAIT_MS ?? 20000)),
  );
  out(`log: ${log}`);
  const text = readFileSync(log, "utf8");
  for (const line of text
    .split("\n")
    .filter((l) => l && !/^\s+at /.test(l))
    .slice(-12)) {
    out(line.slice(0, 200));
  }
  const running = loopPids(root).length > 0;
  out(running ? "loop: RUNNING" : "loop: stopped (see the log above)");
  const verdict = factoryVerdict({
    log: text,
    running,
    pullRequestUrl: undefined,
  });
  out(verdict);
  return {
    ok: true,
    data: { log: latestLog(branch) ?? log, running, verdict },
  };
}
