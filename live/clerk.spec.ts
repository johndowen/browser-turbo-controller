import { writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { completeSetup, mainMenu } from "../e2e/helpers";
import {
  cleanupNote,
  deleteTestUser,
  describeStopped,
  RUN_LIMIT_MS,
  STEP_LIMIT_MS,
  summarise,
  TEST_CODE,
  uniqueTestEmail,
  WRONG_CODE,
} from "../scripts/ci/live-check.mjs";

type Step = { name: string; ok: boolean; detail?: string };

const email = uniqueTestEmail(process.env.GITHUB_RUN_ID);
const steps: Step[] = [];
let running: { name: string; detail?: string } | null = null;
const seen: { lastClerk: string } = { lastClerk: "" };

test.setTimeout(RUN_LIMIT_MS);

const openAccount = async (page: Page) => {
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Account", exact: true }).click();
};

const requestCode = async (page: Page) => {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Code from your email")).toBeVisible({
    timeout: 30_000,
  });
};

const stoppedDetail = async (page: Page, fallback: string) => {
  const alert = await page
    .getByRole("alert")
    .first()
    .textContent({ timeout: 1000 })
    .catch(() => null);
  const screen = await page
    .locator("h1, h2")
    .first()
    .textContent({ timeout: 1000 })
    .catch(() => null);
  return (
    describeStopped({
      screen: screen ? `${screen.trim()} at ${page.url()}` : page.url(),
      alert: alert?.trim(),
      lastClerk: seen.lastClerk,
    }) || fallback
  );
};

const step = async (page: Page, name: string, action: () => Promise<void>) => {
  running = { name };
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      action(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new Error(`step timed out after ${STEP_LIMIT_MS / 1000}s`)),
          STEP_LIMIT_MS,
        );
      }),
    ]);
    steps.push({ name, ok: true });
    running = null;
  } catch (e) {
    const msg = e instanceof Error ? e.message.split("\n")[0] : "";
    const detail = await stoppedDetail(page, msg);
    running = null;
    steps.push({ name, ok: false, detail: `${msg}. ${detail}` });
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

const submitCode = async (page: Page, code: string) => {
  await page.getByLabel("Code from your email").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
};

const signedIn = (page: Page) =>
  expect(page.getByText("Signed in as")).toBeVisible({ timeout: 30_000 });

test.afterAll(async () => {
  const secret = process.env.CLERK_SECRET_KEY ?? "";
  let deleted = false;
  try {
    deleted = await deleteTestUser(email, secret);
  } catch {}
  writeFileSync(
    "live/result.md",
    summarise(steps, cleanupNote(secret, deleted), running),
  );
});

test("a test Rider signs up, signs out, signs in again and is refused a wrong code", async ({
  page,
}) => {
  page.on("response", (r) => {
    if (/clerk/i.test(r.url())) seen.lastClerk = `${r.status()} ${r.url()}`;
  });
  await completeSetup(page);
  await openAccount(page);

  await step(page, "new Rider is created and signed in", async () => {
    await requestCode(page);
    await submitCode(page, TEST_CODE);
    await signedIn(page);
  });

  await step(page, "sign-out leaves the Rider signed out", async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByText("Signed in as")).toHaveCount(0);
  });

  await step(page, "a wrong code is refused with a message", async () => {
    await requestCode(page);
    await submitCode(page, WRONG_CODE);
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Signed in as")).toHaveCount(0);
  });

  await step(page, "returning Rider signs in", async () => {
    await page.reload();
    await openAccount(page);
    await requestCode(page);
    await submitCode(page, TEST_CODE);
    await signedIn(page);
  });
});
