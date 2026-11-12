import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Agents run `pnpm build` first, then set E2E_REUSE_BUILD=1 so each test run
// skips a second build. Without a build on disk it still builds. CI and the
// merge step never set it, so they always test a fresh build.
const reuseBuild =
  Boolean(process.env.E2E_REUSE_BUILD) &&
  existsSync("packages/web/dist/index.html");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // CI runners are small; elsewhere use more workers. Browsers share the machine with other agents' containers.
  workers: process.env.CI ? 2 : 4,
  // One dot per test when output is piped or in CI, so a run costs a few lines to read, not one per test.
  reporter:
    process.env.CI || !process.stdout.isTTY
      ? [["dot"], ["html", { open: "never" }]]
      : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4174",
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block", // Offline/install lifecycle has its own verify:pwa check.
  },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 800 } } },
    { name: "tablet", use: { viewport: { width: 768, height: 720 } } },
    { name: "wide-tablet", use: { viewport: { width: 900, height: 720 } } },
    { name: "desktop", use: { viewport: { width: 1280, height: 720 } } },
  ],
  webServer: {
    command: `${reuseBuild ? "" : "pnpm build && "}pnpm --filter web preview --host 127.0.0.1 --port 4174 --strictPort`,
    url: "http://127.0.0.1:4174",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
