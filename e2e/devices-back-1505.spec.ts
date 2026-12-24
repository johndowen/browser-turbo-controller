import { expect, test } from "@playwright/test";
import { acceptWorkoutSaves, saveWorkout } from "./helpers";

test("1505-S2 Back to Workout returns from Devices to the Pre-Ride screen", async ({
  page,
}) => {
  await acceptWorkoutSaves(page);
  await page.goto("/");
  await saveWorkout(page, "Devices detour", "-10m 60%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await page.getByRole("button", { name: "Open Devices" }).click();
  await page.getByRole("button", { name: "Back to Workout" }).click();
  await expect(page.locator(".preride-title")).toHaveText("Devices detour");
  await expect(
    page.getByRole("button", { name: "Start Ride", exact: true }),
  ).toBeVisible();
  await expect(page.locator('section[aria-label="Devices"]')).toHaveCount(0);
});
