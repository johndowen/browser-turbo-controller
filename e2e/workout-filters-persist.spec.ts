import { expect, test } from "@playwright/test";
import { completeSetup, mainMenu, openWorkouts } from "./helpers";

test("The filters chosen on the workout selection screen are still applied when the Rider leaves the screen and returns", async ({
  page,
}) => {
  await completeSetup(page);
  const search = page.getByRole("searchbox", {
    name: "Search Workouts by name",
  });
  await openWorkouts(page);
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await page
    .getByRole("button", { name: "Show all Workouts", exact: true })
    .click();
  await search.fill("Recovery");
  await expect(page.locator(".wk-grid strong").first()).toBeVisible();
  const shown = await page.locator(".wk-grid strong").allTextContents();
  await mainMenu(page)
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await expect(search).toHaveValue("Recovery");
  await expect(page.locator(".wk-grid strong")).toHaveText(shown);
});

test("A Rider can clear them in one action", async ({ page }) => {
  await completeSetup(page);
  const search = page.getByRole("searchbox", {
    name: "Search Workouts by name",
  });
  await search.fill("no such workout");
  await page
    .getByRole("button", { name: "Show all Workouts", exact: true })
    .click();
  await expect(search).toHaveValue("");
});

test("They stay for the rest of the session and reset when the app is opened again", async ({
  page,
}) => {
  await completeSetup(page);
  const search = page.getByRole("searchbox", {
    name: "Search Workouts by name",
  });
  await search.fill("Recovery");
  await mainMenu(page)
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await expect(search).toHaveValue("Recovery");
  await page.reload();
  await expect(search).toHaveValue("");
});

test("new Rider opening the app sees the Workouts screen with cleared filters", async ({
  page,
}) => {
  await completeSetup(page);
  await expect(
    page.getByRole("searchbox", { name: "Search Workouts by name" }),
  ).toHaveValue("");
});

test("returning Rider sees the filters kept after visiting another screen and coming back", async ({
  page,
}) => {
  await completeSetup(page);
  const search = page.getByRole("searchbox", {
    name: "Search Workouts by name",
  });
  await search.fill("Recovery");
  await mainMenu(page)
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await expect(search).toHaveValue("Recovery");
});
