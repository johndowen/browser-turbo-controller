import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const COMMANDS = [
  "pnpm install --frozen-lockfile",
  "pnpm exec playwright install --with-deps chromium",
  "pnpm exec playwright test --config playwright.live.config.ts",
];

export function liveCheckPlan(env) {
  if (!env.VERIFY_USER || !env.VERIFY_PASSWORD) {
    return {
      run: false,
      message:
        "Live check not set up: add the VERIFY_USER and VERIFY_PASSWORD repository secrets.",
    };
  }
  if (!env.LIVE_SITE_URL) {
    return {
      run: false,
      message: "Live check not set up: LIVE_SITE_URL is not set.",
    };
  }
  return { run: true, commands: [...COMMANDS] };
}

export function runLiveCheck(env, run, log) {
  const plan = liveCheckPlan(env);
  if (!plan.run) {
    log(plan.message);
    return 0;
  }
  for (const command of plan.commands) {
    const code = run(command, env);
    if (code !== 0) return code;
  }
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = (command, env) =>
    spawnSync(command, { shell: true, stdio: "inherit", env }).status ?? 1;
  process.exit(runLiveCheck(process.env, run, console.log));
}
