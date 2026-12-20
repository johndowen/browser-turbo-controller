import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/live",
  testMatch: ["**/*.live.ts"],
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.LIVE_SITE_URL,
    browserName: "chromium",
    trace: "retain-on-failure",
    serviceWorkers: "block",
  },
});
