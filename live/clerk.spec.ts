import { mkdirSync, writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { mainMenu } from "../e2e/helpers";
import {
  cleanupNote,
  deleteTestUser,
  describeSignUp,
  describeStopped,
  EVIDENCE_DIR,
  getTestingToken,
  RUN_LIMIT_MS,
  STEP_LIMIT_MS,
  setupNote,
  summarise,
  TEST_CODE,
  uniqueTestEmail,
  WRONG_CODE,
  withTestingToken,
} from "../scripts/ci/live-check.mjs";

type Step = { name: string; ok: boolean; detail?: string };

const email = uniqueTestEmail(process.env.GITHUB_RUN_ID);
const steps: Step[] = [];
let running: { name: string; detail?: string } | null = null;
let lastClerk = "";
let signUp: { status?: string; lastBody?: string } | null = null;
const consoleLines: string[] = [];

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
  const base =
    describeStopped({
      screen: screen ? `${screen.trim()} at ${page.url()}` : page.url(),
      alert: alert?.trim(),
      lastClerk,
    }) || fallback;
  const signUpNote = describeSignUp(signUp);
  return signUpNote ? `${base}; ${signUpNote}` : base;
};

const saveEvidence = async (page: Page, name: string) => {
  try {
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    await page.screenshot({
      path: `${EVIDENCE_DIR}/screen.png`,
      timeout: 5000,
    });
    const text = await page.locator("body").textContent({ timeout: 2000 });
    writeFileSync(`${EVIDENCE_DIR}/page-text.txt`, text);
  } catch {}
  try {
    writeFileSync(
      `${EVIDENCE_DIR}/console.txt`,
      `Stopped at step: ${name}\n${consoleLines.join("\n")}\n`,
    );
  } catch {}
};

const step = async (
  page: Page,
  name: string,
  action: () => Promise<string | undefined>,
) => {
  running = { name };
  let timer: NodeJS.Timeout | undefined;
  try {
    const detail = await Promise.race([
      action(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new Error(`step timed out after ${STEP_LIMIT_MS / 1000}s`)),
          STEP_LIMIT_MS,
        );
      }),
    ]);
    steps.push({ name, ok: true, detail: detail || undefined });
    running = null;
  } catch (e) {
    const msg = e instanceof Error ? e.message.split("\n")[0] : "";
    const detail = await stoppedDetail(page, msg);
    await saveEvidence(page, name);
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
  page.on("response", async (r) => {
    if (!/clerk/i.test(r.url())) return;
    lastClerk = `${r.status()} ${r.url().split("?")[0]}`;
    if (/\/sign_ups/.test(r.url())) {
      const text = await r.text().catch(() => "");
      let status: string | undefined;
      try {
        const j = JSON.parse(text);
        status = j?.response?.status ?? j?.client?.sign_up?.status;
      } catch {}
      signUp = { status: status ?? `HTTP ${r.status()}`, lastBody: text };
    }
  });
  page.on("console", (m) => consoleLines.push(`[${m.type()}] ${m.text()}`));
  page.on("pageerror", (e) => consoleLines.push(`[pageerror] ${e.message}`));

  await step(page, "a Clerk testing token is obtained", async () => {
    const token = await getTestingToken(process.env.CLERK_SECRET_KEY ?? "");
    await page.route(/clerk\.(accounts\.dev|com)\/v1\//, (route) =>
      route.continue({ url: withTestingToken(route.request().url(), token) }),
    );
    return "bot protection is passed with a testing token";
  });

  await step(page, "the site loads", async () => {
    await page.goto("/", { timeout: 25_000 });
    await expect(
      page
        .getByRole("button", { name: "Set me up", exact: true })
        .or(mainMenu(page))
        .first(),
    ).toBeVisible({ timeout: 25_000 });
  });

  await step(page, "first-run setup", async () => {
    const setMeUp = page.getByRole("button", {
      name: "Set me up",
      exact: true,
    });
    const needed = await setMeUp.isVisible();
    if (needed) {
      await setMeUp.click();
      const setup = page.getByRole("region", { name: "First-run setup" });
      await expect(setup).toBeVisible();
      await setup.getByRole("button", { name: "Skip everything" }).click();
      await expect(setup).toHaveCount(0);
    }
    await expect(mainMenu(page)).toBeVisible();
    return setupNote(needed);
  });

  await step(page, "the Account screen opens", async () => {
    await openAccount(page);
    await expect(page.getByLabel("Email address")).toBeVisible();
  });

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
