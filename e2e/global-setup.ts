import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { chromium, type FullConfig, webkit } from "@playwright/test";
import { chromiumPath } from "../scripts/shots/chromium.mjs";
import {
  completeSetup,
  fakeAccount,
  SETUP_DONE_STATE,
  SETUP_DONE_WEBKIT_STATE,
} from "./helpers";

async function saveSetup(
  launcher: typeof chromium,
  baseURL: string | undefined,
  statePath: string,
) {
  const executablePath =
    launcher === chromium ? chromiumPath(chromium.executablePath()) : undefined;
  const browser = await launcher.launch({ executablePath });
  const context = await browser.newContext({
    baseURL,
    serviceWorkers: "block",
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  await page.addInitScript(
    (value) => {
      localStorage.setItem("fake-auth", value);
    },
    JSON.stringify({ email: "rider@example.com" }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { userId: "fake-user" } }),
  );
  await page.route("**/api/records-*", (route) =>
    route.fulfill({
      json: { plans: [], settings: [], rides: [], ids: [], missing: [] },
    }),
  );
  await fakeAccount(page);
  await completeSetup(page, "200", { fresh: true });
  mkdirSync(dirname(statePath), { recursive: true });
  await context.storageState({ path: statePath, indexedDB: true });
  await browser.close();
}

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  await saveSetup(chromium, baseURL, SETUP_DONE_STATE);
  if (process.env.E2E_WEBKIT === "1") {
    await saveSetup(webkit, baseURL, SETUP_DONE_WEBKIT_STATE);
  }
}
