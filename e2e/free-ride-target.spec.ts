import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

async function endWorkout(page: Page) {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Short", "-1m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(250);
  await page.clock.fastForward("01:10");
}

test("Works with the Simulator in developer mode: a browser test finishes a short Workout with the Simulator, then raises the target well above 25% of 50 W and checks the Simulator receives it.", async ({
  page,
}) => {
  await endWorkout(page);
  const power = page.getByRole("region", { name: "Target power" });
  await expect(power.getByRole("status")).toHaveText(/50 W/);
  const plus = power.getByRole("button", { name: "+50 W", exact: true });
  for (let i = 0; i < 5; i++) await plus.click();
  await expect(power.getByRole("status")).toHaveText(/300 W/);
  await page.clock.fastForward("00:05");
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("300");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(power.getByRole("status")).toHaveText(/300 W/);
});
