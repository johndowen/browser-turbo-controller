import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function e2ePlan(list, env = process.env) {
  const webkit = list.includes("[webkit-phone]");
  if (!webkit) return { install: null, webkit: false };
  return {
    install: env.CI
      ? "pnpm exec playwright install --with-deps webkit"
      : "pnpm exec playwright install webkit",
    webkit: true,
  };
}

function run(command, env = process.env) {
  return spawnSync(command, { shell: true, stdio: "inherit", env });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv
    .slice(2)
    .map((a) => JSON.stringify(a))
    .join(" ");
  const listed = spawnSync(`pnpm exec playwright test --list ${args}`, {
    shell: true,
    encoding: "utf8",
    env: process.env,
  });
  const plan = e2ePlan(`${listed.stdout ?? ""}`);
  if (plan.install) {
    const installed = run(plan.install);
    if (installed.status !== 0) process.exit(installed.status ?? 1);
  }
  const env = plan.webkit ? { ...process.env, E2E_WEBKIT: "1" } : process.env;
  process.exit(run(`pnpm exec playwright test ${args}`, env).status ?? 1);
}
