import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { chromium, type FullConfig } from "@playwright/test";
import { completeSetup, SETUP_DONE_STATE } from "./helpers";

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  const browser = await chromium.launch();
  const context = await browser.newContext({
    baseURL,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  await completeSetup(page, "200", { fresh: true });
  mkdirSync(dirname(SETUP_DONE_STATE), { recursive: true });
  await context.storageState({ path: SETUP_DONE_STATE, indexedDB: true });
  await browser.close();
}
