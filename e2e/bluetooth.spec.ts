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
  // Reuse the screenshot runner's browser-side hardware fake. The production
  // chooser/GATT/notification/control-point adapters still run in Chromium.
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
  await page.clock.runFor(1500);
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("180");
  await expect(rideTile(page, "Heart rate").locator("b")).toHaveText("142");
  await expect(rideTile(page, "Cadence").locator("b")).toHaveText("88");
  // Only the hardware boundary is controlled by the test, not Ride state.
  await page.evaluate(() => {
    (
      window as unknown as { __fakeBluetoothDrop: (name: string) => void }
    ).__fakeBluetoothDrop("E2E Turbo");
  });
  await page.clock.runFor(250); // Repaint the hardware event on the next UI tick.
  await expect(rideStatus(page)).toContainText(
    "Paused: the Turbo disconnected",
  );
  const remaining = await rideTile(page, "To go").locator("b").textContent();
  await page.clock.fastForward("10:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText(
    remaining ?? "",
  );
});
