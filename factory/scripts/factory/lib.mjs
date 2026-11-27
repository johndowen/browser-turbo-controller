import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { readProjectConfig } from "../config/projectConfig.mjs";
import { projectFile } from "../packageRoot.mjs";
import { logsOfBranch } from "./verdict.mjs";

export function sh(command, args = [], options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  return {
    ok: result.status === 0,
    status: result.status ?? 1,
    stdout: (result.stdout ?? "").trim(),
    stderr: (result.stderr ?? "").trim(),
  };
}

export function git(cwd, ...args) {
  return sh("git", args, { cwd });
}

export function cloneDir() {
  if (process.env.FACTORY_CLONE) return process.env.FACTORY_CLONE;
  const top = sh("git", ["rev-parse", "--show-toplevel"]);
  return top.ok ? top.stdout : process.cwd();
}

export function pnpmCommand() {
  if (sh("pnpm", ["--version"]).ok) return ["pnpm"];
  return ["corepack", "pnpm"];
}

export function pnpmRun(cwd, args, options = {}) {
  const [command, ...lead] = pnpmCommand();
  return sh(command, [...lead, ...args], { cwd, ...options });
}

export function tsxRun(cwd, script, args = []) {
  return pnpmRun(cwd, ["--silent", "exec", "tsx", script, ...args]);
}

export function currentBranch(cwd) {
  return git(cwd, "branch", "--show-current").stdout;
}

export function latestLog(branch) {
  const home = homedir();
  let files = [];
  try {
    files = readdirSync(home).map((f) => join(home, f));
  } catch {}
  return logsOfBranch(branch, files)[0];
}

export function loopPids(checkout) {
  const listed = sh("ps", ["-eo", "pid=,args="]);
  const pids = [];
  for (const line of listed.stdout.split("\n")) {
    const match = line.trim().match(/^(\d+)\s+(.*)$/);
    if (!match) continue;
    if (!/tsx (?:factory\/)?\.sandcastle\/(main|supervise)\.ts/.test(match[2]))
      continue;
    const pid = Number(match[1]);
    if (cwdOf(pid) === checkout) pids.push(pid);
  }
  return pids;
}

function cwdOf(pid) {
  const proc = `/proc/${pid}/cwd`;
  if (existsSync(proc)) {
    try {
      return readlinkSync(proc);
    } catch {
      return undefined;
    }
  }
  const lsof = sh("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"]);
  return lsof.stdout
    .split("\n")
    .find((l) => l.startsWith("n"))
    ?.slice(1);
}

export function readEnvFile(path) {
  const values = {};
  if (!existsSync(path)) return values;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) values[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return values;
}

export function sandboxKind(checkout) {
  const fromFile = readEnvFile(join(checkout, ".sandcastle", "factory.env"));
  const chosen = process.env.FACTORY_SANDBOX || fromFile.FACTORY_SANDBOX;
  if (chosen) return chosen;
  return process.platform === "darwin" ? "seatbelt" : "docker";
}

export function imageName() {
  return readProjectConfig(projectFile("factory.settings.json")).image;
}

export function sandboxContainers(root) {
  const listed = sh("docker", [
    "ps",
    "--filter",
    `ancestor=${imageName()}`,
    "--format",
    "{{.ID}}\t{{.Names}}\t{{.Status}}",
  ]);
  if (!listed.ok) return [];
  return listed.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, name, status] = line.split("\t");
      return { id, name, status };
    })
    .filter(({ id }) => {
      const mounts = sh("docker", [
        "inspect",
        "--format",
        "{{range .Mounts}}{{.Source}} {{end}}",
        id,
      ]).stdout;
      return mounts
        .split(" ")
        .some((m) => m === root || m.startsWith(`${root}/`));
    });
}
