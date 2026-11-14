import { expect, test } from "@playwright/test";
import { completeSetup, mainMenu } from "./helpers";

test("each screen has its own URL, and deep links and Back/Forward follow it", async ({
  page,
}) => {
  await completeSetup(page);
  const menu = mainMenu(page);

  await menu.getByRole("button", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/calendar$/);

  await menu.getByRole("button", { name: "Fitness" }).click();
  await expect(page).toHaveURL(/\/fitness$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(menu.getByRole("button", { name: "Calendar" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.goto("/fitness");
  await expect(
    mainMenu(page).getByRole("button", { name: "Fitness" }),
  ).toHaveAttribute("aria-current", "page");
});
