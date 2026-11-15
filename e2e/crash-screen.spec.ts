import { expect, test } from "@playwright/test";
import { layoutFaults } from "./helpers";

test("a render crash shows the fallback, and Reload restores the app", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/#crash-test");
  await expect(page.getByText("Something went wrong")).toBeVisible();
  const reload = page.getByRole("button", { name: "Reload" });
  await expect(reload).toBeFocused();
  await expect(page.locator("body")).not.toContainText("Crash on purpose");
  expect(await layoutFaults(page), "crash screen").toEqual([]);

  await page.evaluate(() => history.replaceState(null, "", "/"));
  await reload.click();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(page.locator("#root")).not.toBeEmpty();
});
