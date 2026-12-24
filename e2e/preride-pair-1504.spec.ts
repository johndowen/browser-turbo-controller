import { expect, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import { acceptWorkoutSaves, saveWorkout } from "./helpers";

const open = async (page: import("@playwright/test").Page) => {
  await page.addInitScript(installFakeBluetooth, [
    { kind: "turbo", name: "E2E Turbo", watts: 180 },
  ]);
  await acceptWorkoutSaves(page);
  await page.goto("/");
  await saveWorkout(page, "Pre-Ride pair", "-10m 60%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
};

test("1504-S2 pairing the Turbo on the Pre-Ride screen connects it without leaving", async ({
  page,
}) => {
  await open(page);
  const row = page.locator(".preride-device").filter({ hasText: /^Turbo/ });
  await row.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(row).toContainText("Connected: E2E Turbo");
  await expect(
    page.getByRole("button", { name: "Start Ride", exact: true }),
  ).toBeEnabled();
  await expect(page.locator(".preride-title")).toHaveText("Pre-Ride pair");
  await expect(page.locator('section[aria-label="Devices"]')).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Use simulated Turbo" }),
  ).toHaveCount(0);
});

test("1504-S3 a cancelled strap chooser shows the message on its row and keeps Pair", async ({
  page,
}) => {
  await open(page);
  const row = page
    .locator(".preride-device")
    .filter({ hasText: "Heart-rate strap" });
  await row.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(row).toContainText("No heart-rate strap was chosen.");
  const pair = row.getByRole("button", { name: "Pair", exact: true });
  await expect(pair).toBeVisible();
  await expect(pair).toBeEnabled();
  await expect(page.locator(".preride-title")).toHaveText("Pre-Ride pair");
  await expect(page.locator('section[aria-label="Devices"]')).toHaveCount(0);
});
