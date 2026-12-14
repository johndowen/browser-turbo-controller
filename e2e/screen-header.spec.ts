import { expect, type Page, test } from "@playwright/test";
import { completeSetup, FRESH_STATE, mainMenu } from "./helpers";

const SCREENS = ["Calendar", "Workouts", "Fitness", "Devices", "Settings"];

const open = (page: Page, name: string) =>
  mainMenu(page).getByRole("button", { name, exact: true }).click();

test("1005-S1 every main screen has one slim header row with its name and no subtitle", async ({
  page,
}) => {
  await completeSetup(page);
  for (const name of SCREENS) {
    await open(page, name);
    const header = page.locator("header.screen-header");
    await expect(header.getByRole("heading", { name })).toBeVisible();
    const box = await header.boundingBox();
    expect(box?.height ?? 999).toBeLessThanOrEqual(56);
    await expect(header.locator("button")).not.toHaveCount(0);
    await expect(page.locator(".page-header__tagline")).toHaveCount(0);
  }
});

test.describe("1005-S2 signed out", () => {
  test("1005-S2 a signed-out device shows only the sign-in screen, no account icon", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("fake-auth", "null"));
    await page.route("**/api/me", (route) =>
      route.fulfill({ json: { userId: "fake-user" } }),
    );
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.locator("header.screen-header")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Not signed in" }),
    ).toHaveCount(0);
  });
});

test("1005-S2 a signed-in Rider sees Signed in as their name on every screen", async ({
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
  await completeSetup(page);
  for (const name of SCREENS) {
    await open(page, name);
    await expect(
      page.getByRole("button", { name: "Signed in as rider@example.com" }),
    ).toBeVisible();
  }
});

test("1005-S3 Plan a Workout and New Workout are header icon buttons", async ({
  page,
}) => {
  await completeSetup(page);
  await open(page, "Workouts");
  await expect(
    page
      .locator("header.screen-header")
      .getByRole("button", { name: "New Workout" }),
  ).toBeVisible();
  await open(page, "Calendar");
  await expect(
    page
      .locator("header.screen-header")
      .getByRole("button", { name: "Plan a Workout" }),
  ).toBeVisible();
  await expect(
    page.locator(".btn--primary", { hasText: "Plan a Workout" }),
  ).toHaveCount(0);
});
