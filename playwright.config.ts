import { existsSync } from "node:fs";
import { chromium, defineConfig } from "@playwright/test";
import { chromiumPath } from "./scripts/shots/chromium.mjs";

const reuseBuild =
  Boolean(process.env.E2E_REUSE_BUILD) &&
  existsSync("packages/web/dist/index.html");
const wallTimeReporter = "./e2e/wall-time-reporter.ts";
const port = Number(process.env.E2E_PORT ?? 4174);

export default defineConfig({
  globalSetup: "./e2e/global-setup.ts",
  testDir: "./e2e",
  testIgnore: ["**/live/**"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  outputDir: process.env.E2E_OUTPUT_DIR ?? "test-results",
  workers: process.env.CI ? 2 : 4,
  reporter:
    process.env.CI || !process.stdout.isTTY
      ? [["dot"], ["html", { open: "never" }], [wallTimeReporter]]
      : [["list"], ["html", { open: "never" }], [wallTimeReporter]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: "chromium",
    launchOptions: { executablePath: chromiumPath(chromium.executablePath()) },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
    storageState: process.env.E2E_PORT
      ? `e2e/.state/setup-done-${process.env.E2E_PORT}.json`
      : "e2e/.state/setup-done.json",
  },
  projects: [
    {
      name: "phone",
      testMatch: ["**/layout-sweep.spec.ts", "**/*-layout.spec.ts"],
      use: { viewport: { width: 390, height: 800 } },
    },
    {
      name: "webkit-phone",
      testMatch: [
        "**/workouts-layout.spec.ts",
        "**/remaining-screens-layout.spec.ts",
        "**/sync-intervals-layout.spec.ts",
        "**/layout-sweep.spec.ts",
      ],
      grep: [
        /@webkit/,
        /(workouts|remaining-screens|sync-intervals)-layout\.spec\.ts/,
      ],
      use: {
        browserName: "webkit",
        viewport: { width: 390, height: 800 },
        storageState: "e2e/.state/setup-done-webkit.json",
      },
    },
    { name: "desktop", use: { viewport: { width: 1280, height: 720 } } },
  ],
  webServer: {
    command: `${reuseBuild ? "" : "VITE_SPOTIFY_CLIENT_ID=e2e-client VITE_CLERK_PUBLISHABLE_KEY=pk_test_e2e pnpm build && "}pnpm --filter web preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
