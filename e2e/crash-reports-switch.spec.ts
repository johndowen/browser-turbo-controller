import { expect, test } from "@playwright/test";
import { completeSetup, layoutFaults, mainMenu } from "./helpers";

test("the crash reports switch is on by default, works by keyboard and survives a reload", async ({
  page,
}) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByText("Privacy", { exact: true }).click();
  await expect(
    page.getByText("Anonymous crash reports are sent to help fix bugs"),
  ).toBeVisible();
  const sw = page.getByRole("switch", { name: "Crash reports" });
  await expect(sw).toBeChecked();
  expect(await layoutFaults(page), "Settings with switch").toEqual([]);
  await sw.focus();
  await page.keyboard.press("Space");
  await expect(sw).not.toBeChecked();
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByText("Privacy", { exact: true }).click();
  await expect(
    page.getByRole("switch", { name: "Crash reports" }),
  ).not.toBeChecked();
});
