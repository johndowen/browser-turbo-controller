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

test("the sign-in screen says the sign-in service is unreachable, offers to try again and fits the width", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.removeItem("fake-auth");
    localStorage.removeItem("session-expiry");
  });
  await blockClerk(page);
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("cannot be reached");
  await expect(
    page.getByRole("button", { name: "Try again", exact: true }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Sign-in, unreachable").toEqual([]);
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
      await page.route("**/api/records-workouts**", (route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: { workouts: [] } })
          : route.fulfill({ json: { ok: true } }),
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
    if (condition === "the sign-in service blocked") {
      await expect(page.getByText("Just finished")).toBeVisible();
      return;
    }
    await expect(
      page.getByText(
        "Your ride isn't saved to your account yet. It's safe on this device.",
      ),
    ).toBeVisible();
    await page.getByRole("button", { name: "Go to Calendar" }).click();
    if (condition.startsWith("expired")) {
      const alert = page
        .getByRole("alert")
        .filter({ hasText: "The Calendar can't load right now." });
      await expect(alert).toBeVisible();
      await expect(
        alert.getByRole("button", { name: "Try again" }),
      ).toBeVisible();
      return;
    }
    await expect(page.getByText("Just finished")).toBeVisible();
  });
}
