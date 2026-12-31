import { expect, type Page, type Request, test } from "@playwright/test";
import { type LiveRequest, liveReport } from "./liveSeen";

const email = process.env.VERIFY_USER ?? "";
const code = process.env.VERIFY_PASSWORD ?? "";
const requests: LiveRequest[] = [];
const pageErrors: string[] = [];
const byRequest = new Map<Request, LiveRequest>();

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    await report(page);
  }
});

async function report(page: Page): Promise<void> {
  const headings = await page.getByRole("heading").allInnerTexts();
  const texts = await page
    .locator('[role="alert"], [role="status"], [class*="empty"]')
    .allInnerTexts();
  process.stderr.write(
    `${liveReport({ url: page.url(), headings, texts, requests, pageErrors }, [email, code])}\n`,
  );
}

test("the verification Rider signs in, sees Fitness today and loads Settings", async ({
  page,
}) => {
  page.on("request", (request) => {
    const seen: LiveRequest = {
      method: request.method(),
      url: request.url(),
      status: null,
      ms: null,
      failure: null,
    };
    byRequest.set(request, seen);
    requests.push(seen);
  });
  page.on("requestfinished", async (request) => {
    const seen = byRequest.get(request);
    if (!seen) return;
    seen.status = (await request.response())?.status() ?? null;
    const end = request.timing().responseEnd;
    seen.ms = end < 0 ? null : end;
  });
  page.on("requestfailed", (request) => {
    const seen = byRequest.get(request);
    if (seen) seen.failure = request.failure()?.errorText ?? "failed";
  });
  page.on("pageerror", (error) => {
    pageErrors.push(String(error.stack ?? error.message));
  });
  const seasonDialog = page.getByRole("dialog", { name: "Your season" });
  await page.addLocatorHandler(seasonDialog, async () => {
    await seasonDialog.getByRole("button", { name: "Not now" }).click();
  });
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from your email").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  const fitnessButton = page
    .getByRole("navigation")
    .getByRole("button", { name: "Fitness" });

  await fitnessButton.click();
  await expect(page.locator("dl.fitness-today dd").first()).toHaveText(
    /^-?\d+\.\d$/,
  );

  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
