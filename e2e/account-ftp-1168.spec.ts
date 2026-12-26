import { expect, test } from "@playwright/test";
import {
  fakeAccount,
  mainMenu,
  openSimulatedRide,
  reopenWorkout,
  saveWorkout,
} from "./helpers";

test("1168-S8 signed in, Workouts, the editor and the Ride use the account's FTP 276 without visiting Settings", async ({
  page,
}) => {
  await fakeAccount(page, { settings: { ftp: 276 } });
  await page.goto("/");
  await expect(mainMenu(page)).toBeVisible();
  await saveWorkout(page, "Threshold", "-10m 100%");
  await expect(page.getByText("Set your FTP to see watts.")).toHaveCount(0);
  await expect(page.locator("body")).toContainText("276");
  await page.reload();
  await expect(page.getByText("Set your FTP in Settings")).toHaveCount(0);
  await reopenWorkout(page, "Threshold");
  await expect(page.locator("body")).toContainText("276");
  await openSimulatedRide(page);
  await expect(page.locator("body")).toContainText("276");
});
