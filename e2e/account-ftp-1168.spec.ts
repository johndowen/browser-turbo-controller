import { expect, test } from "@playwright/test";
import {
  acceptWorkoutSaves,
  mainMenu,
  openSimulatedRide,
  reopenWorkout,
  saveWorkout,
} from "./helpers";

test("1168-S8 signed in, Workouts, the editor and the Ride use the account's FTP 276 without visiting Settings", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "fake-auth",
      JSON.stringify({ email: "rider@example.com" }),
    );
  });
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { userId: "fake-user" } }),
  );
  await page.route("**/api/records-settings", (route) =>
    route.fulfill({
      json: {
        settings: [
          { key: "ftp", value: 276, at: 1 },
          { key: "seasonPlanAsked", value: true, at: 1 },
        ],
      },
    }),
  );
  await page.route("**/api/records-**", (route) =>
    route.request().url().includes("records-settings") ||
    route.request().url().includes("records-workouts")
      ? route.fallback()
      : route.fulfill({ json: { plans: [], settings: [], rides: [] } }),
  );
  await acceptWorkoutSaves(page);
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
