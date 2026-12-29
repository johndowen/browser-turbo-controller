import { expect, type Page, test } from "@playwright/test";
import { completeSetup, fakeAccount, mainMenu } from "./helpers";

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

const innerMark = (page: Page) => page.evaluate(() => history.state?.innerPage);

test("2195-S2 swipe back, Back and the menu close a Workout and the Account page", async ({
  page,
}) => {
  await fakeAccount(page);
  await page.goto("/calendar");
  const menu = mainMenu(page);
  const detail = page.getByRole("region", { name: "Workout detail" });
  const heading = page.getByRole("heading", { name: "Workouts", exact: true });
  const openWorkout = async () => {
    await menu.getByRole("button", { name: "Workouts" }).click();
    await page
      .locator(".wk-grid")
      .getByRole("button", { name: "Recovery Spin" })
      .click();
    await expect(detail).toBeVisible();
  };
  const closed = async () => {
    await expect(page).toHaveURL(/\/workouts$/);
    await expect(detail).toHaveCount(0);
    await expect(heading).toBeVisible();
    await expect.poll(() => innerMark(page)).toBeUndefined();
  };
  await openWorkout();
  await page.goBack();
  await closed();
  await page
    .locator(".wk-grid")
    .getByRole("button", { name: "Recovery Spin" })
    .click();
  await detail.getByRole("button", { name: "Back to Workouts" }).click();
  await closed();
  await page
    .locator(".wk-grid")
    .getByRole("button", { name: "Recovery Spin" })
    .click();
  await menu.getByRole("button", { name: "Workouts" }).click();
  await closed();

  const account = page.getByRole("region", { name: "Account" });
  const openAccount = async () => {
    await menu.getByRole("button", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await expect(account).toBeVisible();
  };
  const accountClosed = async () => {
    await expect(page).toHaveURL(/\/settings$/);
    await expect(account).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Settings" })).toBeVisible();
    await expect.poll(() => innerMark(page)).toBeUndefined();
  };
  await openAccount();
  await page.goBack();
  await accountClosed();
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await account.getByRole("button", { name: "Back" }).click();
  await accountClosed();
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await menu.getByRole("button", { name: "Settings" }).click();
  await accountClosed();
  await page.goBack();
  await expect(page).toHaveURL(/\/workouts$/);
  await expect(heading).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
});

test("2195-S3 an unsaved Workout editor asks before any way of closing it", async ({
  page,
}) => {
  await fakeAccount(page);
  await page.goto("/calendar");
  const menu = mainMenu(page);
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  const heading = page.getByRole("heading", { name: "Workouts", exact: true });
  const dialog = page.getByRole("dialog", { name: "Confirm" });
  const ask = "Discard unsaved changes to this Workout?";
  const openEditor = async () => {
    await page
      .getByRole("button", { name: "New Workout", exact: true })
      .click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await expect(name).toBeVisible();
  };
  const discard = async () => {
    await expect(dialog).toContainText(ask);
    await dialog.getByRole("button", { name: "OK" }).click();
    await expect(name).toHaveCount(0);
    await expect(heading).toBeVisible();
    await expect.poll(() => innerMark(page)).toBeUndefined();
  };
  const keep = async () => {
    await expect(dialog).toContainText(ask);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(name).toBeVisible();
    await expect(page).toHaveURL(/\/workouts$/);
    await expect
      .poll(() => page.evaluate(() => typeof history.state?.innerPage))
      .toBe("string");
  };
  await menu.getByRole("button", { name: "Workouts" }).click();
  await openEditor();
  await page.goBack();
  await keep();
  await page.goBack();
  await discard();
  await openEditor();
  await menu.getByRole("button", { name: "Workouts" }).click();
  await keep();
  await menu.getByRole("button", { name: "Workouts" }).click();
  await discard();
  await openEditor();
  await page.getByRole("button", { name: "Back to Workouts" }).click();
  await discard();
  await page.goBack();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
});
