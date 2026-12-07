import { expect, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import {
  completeSetup,
  mainMenu,
  rideStatus,
  rideTile,
  saveWorkout,
} from "./helpers";

test("scripted Bluetooth Turbo and strap pair, send readings and pause the Ride on disconnect", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await page.addInitScript(installFakeBluetooth, [
    { kind: "turbo", name: "E2E Turbo", watts: 180, cadence: 88 },
    { kind: "heart-rate-strap", name: "E2E Strap", bpm: 142 },
  ]);
  await completeSetup(page);
  await mainMenu(page)
    .getByRole("button", { name: "Devices", exact: true })
    .click();
  const turbo = page.locator(".devices__item").filter({ hasText: "Turbo" });
  const strap = page
    .locator(".devices__item")
    .filter({ hasText: "Heart-rate strap" });
  await turbo.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(turbo).toContainText("E2E Turbo");
  await strap.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(strap).toContainText("E2E Strap");
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Bluetooth ride", "-60m 90%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start Ride", exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Use simulated Turbo" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await page
    .getByRole("button", { name: "Ride without music" })
    .click({ timeout: 2000 })
    .catch(() => undefined);
  await page.clock.runFor(1500);
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("180");
  await expect(page.locator("[data-ring-label=heart-rate] b")).toHaveText(
    "142",
  );
  await expect(page.locator("[data-ring-label=cadence] b")).toHaveText("88");
  await page.evaluate(() => {
    (
      window as unknown as { __fakeBluetoothDrop: (name: string) => void }
    ).__fakeBluetoothDrop("E2E Turbo");
  });
  await page.clock.runFor(250);
  await expect(rideStatus(page)).toContainText(
    "Paused: the Turbo disconnected",
  );
  const remaining = await rideTile(page, "To go").locator("b").textContent();
  await page.clock.fastForward("10:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText(
    remaining ?? "",
  );
});
