import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

async function rideToBoundary(page: Page) {
  await completeSetup(page);
  await saveWorkout(
    page,
    "Countdown ride",
    "Warmup\n-10m 50%\n\nTempo\n-10m 83%",
  );
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await page
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.waitForTimeout(3000);
  await page
    .getByRole("button", { name: "Jump to 6 seconds before the next Step" })
    .click();
}

const countdown = (page: Page) => page.locator(".ride-step-countdown");

test("the Step countdown is a centred 80% overlay; the number does not intercept taps: every control stays reachable and operable while it shows", async ({
  page,
}) => {
  await rideToBoundary(page);
  await expect(countdown(page)).toBeVisible({ timeout: 15000 });
  const box = await countdown(page).boundingBox();
  const view = page.viewportSize();
  if (!box || !view) throw new Error("no countdown or viewport");
  expect(Math.abs(box.x + box.width / 2 - view.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - view.height / 2)).toBeLessThan(2);
  expect(
    await countdown(page).evaluate((el) => getComputedStyle(el).opacity),
  ).toBe("0.8");
  const digit = await page
    .locator(".ride-dial-power")
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
  const size = await countdown(page).evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).fontSize),
  );
  expect(size).toBeCloseTo(digit * 3, 0);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(countdown(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Resume", exact: true }),
  ).toBeVisible();
  const frozen = await countdown(page).textContent();
  await page.waitForTimeout(1500);
  expect(await countdown(page).textContent()).toBe(frozen);
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
});

test("the number is centred over the display at 80% opacity, 3 times the height of the watts gauge digits, and the layout does not shift when it appears or disappears", async ({
  page,
}) => {
  await rideToBoundary(page);
  await expect(countdown(page)).toBeVisible({ timeout: 15000 });
  const tile = page.locator(".ride-dial");
  const place = () =>
    tile.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.x + window.scrollX,
        y: r.y + window.scrollY,
        width: r.width,
        height: r.height,
      };
    });
  const withIt = await place();
  await expect(countdown(page)).toBeHidden({ timeout: 15000 });
  const without = await place();
  expect(withIt).toEqual(without);
});
