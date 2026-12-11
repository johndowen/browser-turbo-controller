import { expect, test } from "@playwright/test";
import {
  completeSetup,
  fakeAccount,
  layoutFaults,
  mainMenu,
  openSimulatedRide,
  rideStatus,
  saveWorkout,
  simulator,
} from "./helpers";

const openAccount = async (page: import("@playwright/test").Page) => {
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Account", exact: true }).click();
};

const blockClerk = (page: import("@playwright/test").Page) =>
  page.route(/clerk/i, (route) => route.abort());

test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

test("the app starts and shows its first screen with the sign-in service blocked", async ({
  page,
}) => {
  await blockClerk(page);
  await completeSetup(page);
  await expect(
    mainMenu(page).getByRole("button", { name: "Workouts" }),
  ).toHaveAttribute("aria-current", "page");
});

test("Account says the sign-in service is unreachable, keeps a way out and fits the width", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.removeItem("fake-auth"));
  await blockClerk(page);
  await completeSetup(page);
  await openAccount(page);
  await expect(page.getByRole("alert")).toContainText("cannot be reached");
  expect(await layoutFaults(page), "Account, unreachable").toEqual([]);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("region", { name: "Settings" })).toBeVisible();
});

for (const condition of [
  "no network",
  "the sign-in service blocked",
  "expired connections and the connections service failing",
]) {
  test(`a Ride can be started, recorded and finished with ${condition}`, async ({
    page,
    context,
  }) => {
    await blockClerk(page);
    if (condition.startsWith("expired")) {
      await page.route(/\/api\//, (route) =>
        route.fulfill({ status: 500, body: "down" }),
      );
      await page.addInitScript(() => {
        localStorage.setItem(
          "spotify-sign-in",
          JSON.stringify({
            accessToken: "old",
            refreshToken: "gone",
            expiresAt: 1,
          }),
        );
        localStorage.setItem("apple-music-sign-in", "expired");
      });
    }
    await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
    await completeSetup(page);
    await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
    await saveWorkout(page, "Short", "Main set\n-5m 60%");
    if (condition === "no network") await context.setOffline(true);
    await openSimulatedRide(page);
    await simulator(page).locator("summary").click();
    await simulator(page)
      .getByRole("button", { name: "Start pedalling", exact: true })
      .click();
    await page.clock.runFor(250);
    await expect(rideStatus(page)).not.toContainText("Paused");
    await page.clock.fastForward("01:00");
    await page.getByRole("button", { name: "Finish", exact: true }).click();
    await page
      .getByRole("button", { name: "Finish and save", exact: true })
      .click();
    await expect(page.getByText("Just finished")).toBeVisible();
  });
}
