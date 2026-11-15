import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const reuseBuild =
  Boolean(process.env.E2E_REUSE_BUILD) &&
  existsSync("packages/web/dist/index.html");
const port = Number(process.env.E2E_PORT ?? 4174);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : 4,
  reporter:
    process.env.CI || !process.stdout.isTTY
      ? [["dot"], ["html", { open: "never" }]]
      : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "phone",
      testMatch: ["**/layout-sweep.spec.ts", "**/*-layout.spec.ts"],
      use: { viewport: { width: 390, height: 800 } },
    },
    { name: "desktop", use: { viewport: { width: 1280, height: 720 } } },
  ],
  webServer: {
    command: `${reuseBuild ? "" : "VITE_SPOTIFY_CLIENT_ID=e2e-client pnpm build && "}pnpm --filter web preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
