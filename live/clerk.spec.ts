import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { completeSetup, mainMenu } from "../e2e/helpers";
import {
  cleanupNote,
  deleteTestUser,
  summarise,
  TEST_CODE,
  uniqueTestEmail,
  WRONG_CODE,
} from "../scripts/ci/live-check.mjs";

type Step = { name: string; ok: boolean; detail?: string };

const email = uniqueTestEmail(process.env.GITHUB_RUN_ID);
const steps: Step[] = [];

const openAccount = async (page: import("@playwright/test").Page) => {
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Account", exact: true }).click();
};

const requestCode = async (page: import("@playwright/test").Page) => {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Code from your email")).toBeVisible({
    timeout: 30_000,
  });
};

const step = async (
  page: import("@playwright/test").Page,
  name: string,
  action: () => Promise<void>,
) => {
  try {
    await action();
    steps.push({ name, ok: true });
  } catch (e) {
    const alert = await page
      .getByRole("alert")
      .first()
      .textContent({ timeout: 1000 })
      .catch(() => null);
    const text = alert ?? (e instanceof Error ? e.message.split("\n")[0] : "");
    steps.push({ name, ok: false, detail: text });
    throw e;
  }
};

const signedIn = (page: import("@playwright/test").Page) =>
  expect(page.getByText(`Signed in as`)).toBeVisible({ timeout: 30_000 });

test.afterAll(async () => {
  const secret = process.env.CLERK_SECRET_KEY ?? "";
  let deleted = false;
  try {
    deleted = await deleteTestUser(email, secret);
  } catch {}
  writeFileSync(
    "live/result.md",
    summarise(steps, cleanupNote(secret, deleted)),
  );
});

test("a test Rider signs up, signs out, signs in again and is refused a wrong code", async ({
  page,
}) => {
  await completeSetup(page);
  await openAccount(page);

  await step(page, "new Rider is created and signed in", async () => {
    await requestCode(page);
    await page.getByLabel("Code from your email").fill(TEST_CODE);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signedIn(page);
  });

  await step(page, "sign-out leaves the Rider signed out", async () => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(page.getByText("Signed in as")).toHaveCount(0);
  });

  await step(page, "a wrong code is refused with a message", async () => {
    await requestCode(page);
    await page.getByLabel("Code from your email").fill(WRONG_CODE);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Signed in as")).toHaveCount(0);
  });

  await step(page, "returning Rider signs in", async () => {
    await page.reload();
    await openAccount(page);
    await requestCode(page);
    await page.getByLabel("Code from your email").fill(TEST_CODE);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await signedIn(page);
  });
});
