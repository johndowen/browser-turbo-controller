import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openSimulatedRide,
  reopenWorkout,
  saveWorkout,
  simulator,
} from "./helpers";

const CONNECT = { timeout: 45_000 };

async function pairedRemoteRiding(page: Page, browser: Browser) {
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.goto("/devices");
  await page
    .locator(".devices__kind", { hasText: "Remote" })
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const link = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!link) throw new Error("No pairing link shown");
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);
  await page.goto("/");
  await reopenWorkout(page, "Short");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  const pause = phone.getByRole("button", { name: "Pause", exact: true });
  await expect(pause).toBeVisible(CONNECT);

  return { phone, pause, context };
}

function setVisibility(phone: Page, state: "hidden" | "visible") {
  return phone.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

test("the ticket records what the Remote does when its page is hidden or the phone locks, and when the Rider comes back", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const { phone, pause, context } = await pairedRemoteRiding(page, browser);
  await setVisibility(phone, "hidden");
  await setVisibility(phone, "visible");
  await expect(pause).toBeEnabled();
  await expect(phone.getByText("Reconnecting…")).toHaveCount(0);
  await context.close();
});

test("a returning Rider whose Remote was hidden sees it lost contact and cannot send queued commands", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const { phone, pause, context } = await pairedRemoteRiding(page, browser);
  await setVisibility(phone, "hidden");
  await phone.evaluate(() => {
    const real = Date.now.bind(Date);
    Date.now = () => real() + 4500;
  });
  await setVisibility(phone, "visible");
  await expect(phone.getByText("Reconnecting…")).toBeVisible();
  await expect(pause).toBeDisabled();
  await context.close();
});
