import { expect, test } from "@playwright/test";
import { completeSetup, mainMenu } from "./helpers";

test("filters set on the Workouts screen survive visiting other screens, clear in one action and reset on reload", async ({
  page,
}) => {
  await completeSetup(page);
  const search = page.getByRole("searchbox", {
    name: "Search Workouts by name",
  });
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
  await search.fill("no such workout");
  await page
    .getByRole("button", { name: "Show all Workouts", exact: true })
    .click();
  await expect(search).toHaveValue("");
  await search.fill("Recovery");
  await page.reload();
  await expect(search).toHaveValue("");
});
