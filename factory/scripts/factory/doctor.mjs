import { existsSync } from "node:fs";
import { join } from "node:path";
import { factoryRel } from "../packageRoot.mjs";
import {
  cloneDir,
  imageName,
  pnpmRun,
  readEnvFile,
  sandboxKind,
  sh,
} from "./lib.mjs";

function gitleaksFound(root, kind) {
  if (sh("gitleaks", ["version"]).ok) return true;
  if (existsSync(join(root, "gitleaks"))) return true;
  return (
    kind === "docker" &&
    sh("docker", [
      "run",
      "--rm",
      "--entrypoint",
      "gitleaks",
      imageName(),
      "version",
    ]).ok
  );
}

function browserLibraries(root) {
  const found = pnpmRun(root, [
    "--silent",
    "exec",
    "node",
    "-e",
    "const{chromium}=require('@playwright/test');process.stdout.write(chromium.executablePath())",
  ]);
  const exe = found.stdout;
  if (!found.ok || !exe || !existsSync(exe)) return false;
  if (process.platform !== "linux") return true;
  const ldd = sh("ldd", [exe]);
  return ldd.ok ? !/not found/.test(ldd.stdout) : true;
}

export async function doctor({ out }) {
  const root = cloneDir();
  const kind = sandboxKind(root);
  const env = readEnvFile(join(root, ".sandcastle", ".env"));
  const docker = kind === "docker";
  const dockerUp = docker && sh("docker", ["info"]).ok;
  const checks = [
    {
      name: "docker",
      ok: !docker || dockerUp,
      skipped: !docker,
      fix: "Start Docker (Docker Desktop with WSL integration on, or the docker service), then run doctor again.",
    },
    {
      name: "sandbox image",
      ok:
        !docker ||
        (dockerUp && sh("docker", ["image", "inspect", imageName()]).ok),
      skipped: !docker,
      fix: `Build it: pnpm exec sandcastle docker build-image --image-name ${imageName()}`,
    },
    {
      name: "agent auth",
      ok: Boolean(env.CLAUDE_CODE_OAUTH_TOKEN || env.ANTHROPIC_API_KEY),
      fix: `Put CLAUDE_CODE_OAUTH_TOKEN (or ANTHROPIC_API_KEY) in .sandcastle/.env; see ${factoryRel(".sandcastle/.env.example")}.`,
    },
    {
      name: "gitleaks",
      ok: gitleaksFound(root, kind),
      fix: "Install it: brew install gitleaks (or rebuild the sandbox image).",
    },
    {
      name: "browser libraries",
      ok: browserLibraries(root),
      fix: "Run: pnpm exec playwright install --with-deps chromium",
    },
  ];
  for (const c of checks) {
    const state = c.skipped
      ? "skipped (not needed for this sandbox)"
      : c.ok
        ? "ok"
        : `MISSING. ${c.fix}`;
    out(`${c.name}: ${state}`);
  }
  const missing = checks.filter((c) => !c.ok);
  return {
    ok: missing.length === 0,
    error: missing.length
      ? `${missing.length} prerequisite(s) missing: ${missing.map((c) => c.name).join(", ")}`
      : undefined,
    data: { sandbox: kind, checks },
  };
}
