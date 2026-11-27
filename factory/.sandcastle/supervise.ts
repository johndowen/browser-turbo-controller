import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { logSlug } from "../scripts/factory/verdict.mjs";
import { factoryFile } from "../scripts/packageRoot.mjs";
import { createReporter } from "./keeper.ts";
import { notifyOwner } from "./notify.ts";
import { describeOutcome, outcomeFile, readOutcome } from "./outcome.ts";
import {
  describeState,
  describeStranded,
  type SupervisorState,
  strandedBranches,
  supervise,
} from "./supervisor.ts";

const git = (...args: string[]) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();
const branch = git("branch", "--show-current");
const dir = join(homedir(), ".factory-supervisor");
const stateFile = join(dir, `${logSlug(branch)}.json`);
const outcomePath = outcomeFile(logSlug(branch));

function readState(): SupervisorState | undefined {
  try {
    return JSON.parse(readFileSync(stateFile, "utf8"));
  } catch {
    return undefined;
  }
}

function stranded(): string[] {
  const names = git(
    "branch",
    "--format=%(refname:short)",
    "--list",
    "sandcastle/issue-*",
  )
    .split("\n")
    .filter(Boolean);
  return strandedBranches(
    names.map((name) => {
      let merged = true;
      try {
        git("merge-base", "--is-ancestor", name, "HEAD");
      } catch {
        merged = false;
      }
      return {
        name,
        mergedIntoHead: merged,
        ahead: Number(git("rev-list", "--count", `HEAD..${name}`)),
      };
    }),
  );
}

function openTickets(): number {
  const out = execFileSync(
    "bash",
    [factoryFile(".sandcastle/ready-issues.sh")],
    {
      encoding: "utf8",
    },
  );
  return (JSON.parse(out) as unknown[]).length;
}

if (process.argv.includes("--status")) {
  console.log(describeState(readState()));
  console.log(describeOutcome(readOutcome(outcomePath)));
  console.log(describeStranded(stranded()));
  process.exit(0);
}

mkdirSync(dir, { recursive: true });
function notifyServiceManager(state: string) {
  if (process.env.NOTIFY_SOCKET)
    spawn("systemd-notify", [state], { stdio: "ignore" });
}

const reporter = createReporter({
  notifyAlive: () => notifyServiceManager("WATCHDOG=1"),
});
notifyServiceManager("--ready");
setInterval(() => reporter.tick(), 60_000).unref();
const end = await supervise({
  runLoop: () =>
    new Promise((resolve) => {
      let tail = "";
      rmSync(outcomePath, { force: true });
      const child = spawn("pnpm", ["run", "sandcastle"], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      const keep = (chunk: Buffer) => {
        process.stdout.write(chunk);
        reporter.sawOutput(chunk.toString());
        tail = (tail + chunk.toString()).split("\n").slice(-30).join("\n");
      };
      child.stdout.on("data", keep);
      child.stderr.on("data", keep);
      child.on("close", (code) =>
        resolve({ code: code ?? 1, tail, outcome: readOutcome(outcomePath) }),
      );
    }),
  openTickets: async () => openTickets(),
  behindMain: async () => {
    git("fetch", "-q", "origin");
    try {
      git("merge-base", "--is-ancestor", "origin/main", "HEAD");
      return false;
    } catch {
      return true;
    }
  },
  mergeMain: async () => {
    git("merge", "--no-edit", "origin/main");
  },
  notify: async (message) => notifyOwner(message),
  save: (state) => writeFileSync(stateFile, JSON.stringify(state)),
  log: (line) => console.log(line),
});
process.exit(end.state === "finished" ? 0 : 1);
