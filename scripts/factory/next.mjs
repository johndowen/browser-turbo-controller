import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cloneDir, loopPids, sh } from "./lib.mjs";

export const DEFAULT_DAILY_OUTPUT_TOKENS = 5_000_000;
export const MAX_FAILED_STARTS = 3;

const PRIORITY = ["P0", "P1", "P2", "P3"];

export function startableBranch(name) {
  return /^feature\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name);
}

export function pickNextBranch(tickets) {
  const best = new Map();
  for (const t of tickets) {
    if (!t.labels.includes("ready-for-agent")) continue;
    if (t.labels.includes("security")) continue;
    if (/^Spec:/i.test(t.title ?? "")) continue;
    if ((t.openBlockers ?? 0) > 0) continue;
    const groups = t.labels.filter((l) => l.startsWith("branch:"));
    if (groups.length !== 1) continue;
    const branch = groups[0].slice("branch:".length);
    if (!startableBranch(branch)) continue;
    const found = PRIORITY.findIndex((p) => t.labels.includes(p));
    const rank = found === -1 ? PRIORITY.length : found;
    if (!best.has(branch) || rank < best.get(branch)) best.set(branch, rank);
  }
  const ordered = [...best.entries()].sort(
    (a, b) => a[1] - b[1] || a[0].localeCompare(b[0]),
  );
  return ordered[0]?.[0];
}

export async function runNext(deps) {
  const state = deps.readState();
  const today = deps.today();
  const save = (patch) => deps.writeState({ ...state, ...patch });
  if (deps.isRunning()) return { action: "busy" };
  if (state.failures >= MAX_FAILED_STARTS) {
    if (!state.stopNotified) {
      deps.notify(
        `The factory stopped after ${MAX_FAILED_STARTS} failed branch starts in a row. Fix the cause, then run: pnpm factory next --reset`,
      );
      save({ stopNotified: true });
    }
    return { action: "stopped" };
  }
  if (deps.outputTokensToday() >= deps.dailyCap) {
    if (state.capNotifiedDay !== today) {
      deps.notify(
        `The factory reached its daily cap of ${deps.dailyCap} output tokens and starts no new branch until tomorrow.`,
      );
      save({ capNotifiedDay: today });
    }
    return { action: "capped" };
  }
  const branch = pickNextBranch(deps.listTickets());
  if (!branch) {
    deps.log("next: nothing is ready for agents; ending.");
    return { action: "idle" };
  }
  const started = await deps.start(branch);
  if (started) {
    save({ failures: 0, stopNotified: false });
    return { action: "started", branch };
  }
  const failures = (state.failures ?? 0) + 1;
  save({ failures });
  deps.log(`next: starting ${branch} failed (${failures} in a row).`);
  if (failures >= MAX_FAILED_STARTS) {
    deps.notify(
      `The factory stopped after ${MAX_FAILED_STARTS} failed branch starts in a row, the last on ${branch}. Fix the cause, then run: pnpm factory next --reset`,
    );
    save({ failures, stopNotified: true });
    return { action: "stopped", branch };
  }
  return { action: "failed", branch };
}

const stateFile = () =>
  join(process.env.HOME ?? homedir(), "factory-next.json");
const usageFile = () =>
  join(process.env.HOME ?? homedir(), "factory-usage.json");
const day = () => new Date().toISOString().slice(0, 10);

function readJson(file, fallback) {
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
}

export function recordOutputTokens(count) {
  const usage = readJson(usageFile(), {});
  const total = usage.day === day() ? usage.outputTokens : 0;
  writeFileSync(
    usageFile(),
    JSON.stringify({ day: day(), outputTokens: total + count }),
  );
}

export function dailyCapFromEnv(env = process.env) {
  const n = Number(env.FACTORY_DAILY_OUTPUT_TOKENS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_DAILY_OUTPUT_TOKENS;
}

export async function next({ args, out }) {
  if (args.includes("--reset")) {
    writeFileSync(stateFile(), JSON.stringify({ failures: 0 }));
    out("next: failure count cleared.");
    return { ok: true, data: { reset: true } };
  }
  const root = cloneDir();
  const result = await runNext({
    readState: () => readJson(stateFile(), { failures: 0 }),
    writeState: (s) => writeFileSync(stateFile(), JSON.stringify(s)),
    today: day,
    isRunning: () => loopPids(root).length > 0,
    outputTokensToday: () => {
      const usage = readJson(usageFile(), {});
      return usage.day === day() ? usage.outputTokens : 0;
    },
    dailyCap: dailyCapFromEnv(),
    listTickets: () => {
      const listed = sh("gh", [
        "issue",
        "list",
        "--state",
        "open",
        "--label",
        "ready-for-agent",
        "--limit",
        "200",
        "--json",
        "number,title,labels,blockedBy",
      ]);
      if (!listed.ok) return [];
      return JSON.parse(listed.stdout).map((t) => ({
        number: t.number,
        title: t.title,
        labels: t.labels.map((l) => l.name),
        openBlockers: (t.blockedBy ?? []).filter((b) => b.state !== "CLOSED")
          .length,
      }));
    },
    start: async (branch) => {
      const dir = `${root}-wt`;
      const run = (verb, extra = []) =>
        sh(
          process.execPath,
          [join(root, "scripts/factory/factory.mjs"), verb, ...extra],
          {
            cwd: verb === "launch" ? dir : root,
          },
        );
      if (!existsSync(dir) && !run("branch", [branch]).ok) return false;
      return run("launch").ok;
    },
    notify: (message) =>
      sh("pnpm", ["exec", "tsx", ".sandcastle/notify.ts", message], {
        cwd: root,
      }),
    log: (line) => out(line),
  });
  out(`next: ${result.action}${result.branch ? ` ${result.branch}` : ""}`);
  return { ok: result.action !== "failed", data: result };
}
