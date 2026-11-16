import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "clerk.spec.ts",
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.LIVE_SITE_URL,
    browserName: "chromium",
    serviceWorkers: "block",
    viewport: { width: 1280, height: 720 },
  },
});
