import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openSimulatedRide,
  reopenWorkout,
  saveWorkout,
  simulator,
} from "./helpers";

const CONNECT = { timeout: 45_000 };

const remoteCard = (page: Page) =>
  page.locator(".devices__kind", { hasText: "Remote" });

test("Pauses and Resumes a Ride from the Remote and the Ride screen follows", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.goto("/devices");
  await remoteCard(page)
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
  await expect(page.getByText("Remote connected")).toBeVisible(CONNECT);
  await expect(phone.getByText("Paused", { exact: true })).toBeVisible(CONNECT);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  const pause = phone.getByRole("button", { name: "Pause", exact: true });
  await expect(pause).toBeVisible(CONNECT);
  await expect(
    phone.getByRole("button", { name: /Finish|Discard/ }),
  ).toHaveCount(0);
  await pause.click();
  await expect(page.locator(".ride-toast")).toHaveText("Paused");
  const resume = phone.getByRole("button", { name: "Resume", exact: true });
  await expect(resume).toBeVisible(CONNECT);
  await resume.click();
  await expect(page.locator(".ride-toast")).toHaveText("Resumed");
  await expect(pause).toBeVisible(CONNECT);
  await context.close();
});

test("the Ride screen offers Pair a Remote when none is paired", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  await page
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  await expect(page.getByRole("region", { name: "Devices" })).toBeVisible();
});
