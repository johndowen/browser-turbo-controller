import { expect, test } from "@playwright/test";
import {
  completeSetup,
  layoutFaults,
  mainMenu,
  openSimulatedRide,
  rideStatus,
  saveWorkout,
  simulator,
} from "./helpers";

test("the Fitness tab shows the best power card with a Ride and a link to it", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  await expect(page.getByText("Best power")).toHaveCount(0);

  await mainMenu(page).getByRole("button", { name: "Workouts" }).click();
  await saveWorkout(page, "Short ride", "-10m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(rideStatus(page)).toHaveText("Finished");
  await page.getByRole("button", { name: "Back to library" }).click();

  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  const card = page.locator(".fitness-bests");
  await expect(card).toContainText("5 seconds");
  await expect(card).toContainText("No 20 minute best yet");
  expect(await layoutFaults(page), "Fitness with best power").toEqual([]);
  await card.getByRole("button").first().click();
  await expect(page.getByRole("button", { name: /Back/ })).toBeVisible();
});
