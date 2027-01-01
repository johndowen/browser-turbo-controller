import { expect, test } from "@playwright/test";
import {
  completeSetup,
  fakeAccount,
  mainMenu,
  openWorkouts,
  saveWorkout,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

test("search, Source and clear filters lead to a read-only Starter and an editable saved copy", async ({
  page,
}) => {
  await completeSetup(page);
  const search = page.getByRole("searchbox", {
    name: "Search Workouts by name",
  });
  await openWorkouts(page);
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No Workouts of your own yet" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Show all Workouts", exact: true })
    .click();
  await search.fill("Recovery Spin");
  await expect(page.locator(".wk-grid strong")).toHaveText(["Recovery Spin"]);
  await search.fill("no such workout");
  await expect(
    page.getByRole("heading", { name: "No Workouts match", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Show all Workouts", exact: true })
    .click();
  await expect(search).toHaveValue("");
  await page
    .locator(".wk-grid")
    .getByRole("button")
    .filter({ hasText: "Recovery Spin" })
    .click();
  const detail = page.getByRole("region", { name: "Workout detail" });
  await expect(
    detail.getByRole("button", { name: "Edit", exact: true }),
  ).toHaveCount(0);
  await expect(
    detail.getByRole("button", { name: "Delete", exact: true }),
  ).toHaveCount(0);
  await detail
    .getByRole("button", { name: "Save to Workout Library", exact: true })
    .click();
  await expect(
    detail.getByRole("button", { name: "Edit", exact: true }),
  ).toBeVisible();
  await detail.getByRole("button", { name: "Back to Workouts" }).click();
  await openWorkouts(page);
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await expect(page.locator(".wk-grid strong")).toHaveText(["Recovery Spin"]);
});

test("a saved Workout can be planned, moved and removed on Calendar", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-11T10:00:00Z"));
  await completeSetup(page);
  await saveWorkout(page, "Planned hour", "-60m 60%");
  await page
    .getByRole("button", { name: "Back to Workouts", exact: true })
    .click();
  await openWorkouts(page);
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await page
    .locator(".wk-grid")
    .getByRole("button")
    .filter({ hasText: "Planned hour" })
    .click();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByLabel("Plan for", { exact: true }).fill("2026-11-16");
  await page
    .getByRole("button", { name: "Add to Calendar", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Workout detail" }),
  ).toContainText('Planned "Planned hour" for 2026-11-16');
  await mainMenu(page)
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await page
    .locator('header.screen-header summary[aria-label="More actions"]')
    .click();
  await page
    .locator("details")
    .getByRole("button", { name: "Plan a Workout" })
    .click();
  const day = page
    .locator(".plan-day")
    .filter({ has: page.getByText("Planned hour", { exact: true }) });
  await day.locator("summary").click();
  await day.getByRole("button", { name: "Move to another day" }).click();
  await expect(day.getByLabel("Move to", { exact: true })).toHaveValue(
    "2026-11-16",
  );
  await day.getByLabel("Move to", { exact: true }).fill("2026-11-17");
  await expect(day).toHaveCount(1);
  await page.reload();
  await mainMenu(page)
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await page
    .locator('header.screen-header summary[aria-label="More actions"]')
    .click();
  await page
    .locator("details")
    .getByRole("button", { name: "Plan a Workout" })
    .click();
  await day.locator("summary").click();
  await day.getByRole("button", { name: "Move to another day" }).click();
  await expect(day.getByLabel("Move to", { exact: true })).toHaveValue(
    "2026-11-17",
  );
  await day.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(day).toHaveCount(0);
});
