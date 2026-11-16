import { expect, type Page, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import {
  completeSetup,
  mainMenu,
  openSimulatedRide,
  rideStatus,
  saveWorkout,
} from "./helpers";

async function storedRideLineCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("browser-turbo-controller");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains("rideLines")) {
            db.close();
            resolve(0);
            return;
          }
          const count = db
            .transaction("rideLines")
            .objectStore("rideLines")
            .count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => reject(count.error);
        };
      }),
  );
}

async function interruptRide(page: Page, withTurbo: boolean) {
  if (withTurbo) {
    await page.addInitScript(installFakeBluetooth, [
      { kind: "turbo", name: "E2E Turbo", watts: 180, cadence: 88 },
    ]);
    await page.addInitScript(() => {
      const w = window as unknown as {
        __fakeBluetooth: { id?: string; name: string }[];
        navigator: { bluetooth: { getDevices: () => Promise<unknown[]> } };
      };
      for (const d of w.__fakeBluetooth) d.id = `fake-${d.name}`;
      w.navigator.bluetooth.getDevices = async () => w.__fakeBluetooth;
    });
  }
  await completeSetup(page);
  if (withTurbo) {
    await mainMenu(page)
      .getByRole("button", { name: "Devices", exact: true })
      .click();
    const turbo = page.locator(".devices__item").filter({ hasText: "Turbo" });
    await turbo.getByRole("button", { name: "Pair", exact: true }).click();
    await expect(turbo).toContainText("E2E Turbo");
    await mainMenu(page)
      .getByRole("button", { name: "Workouts", exact: true })
      .click();
  }
  await saveWorkout(page, "Recovered ride", "-60m 90%");
  if (withTurbo) {
    await page.getByRole("button", { name: "Start ride", exact: true }).click();
    await page.getByRole("button", { name: "Start Ride", exact: true }).click();
    await page
      .getByRole("button", { name: "Ride without music" })
      .click({ timeout: 2000 })
      .catch(() => undefined);
    await expect(
      page.getByRole("region", { name: "Ride controls", exact: true }),
    ).toBeVisible();
  } else {
    await openSimulatedRide(page);
  }
  await expect.poll(() => storedRideLineCount(page)).toBeGreaterThan(0);
  await page.reload();
  await expect(mainMenu(page)).toBeVisible();
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await page.getByRole("button", { name: "Resume Ride" }).click();
  await expect(rideStatus(page)).toContainText("recovered after a crash");
}

for (const withTurbo of [true, false]) {
  test(`recovered Ride screen fits the width with ${withTurbo ? "a Turbo connected" : "no Turbo"}`, async ({
    page,
  }) => {
    await interruptRide(page, withTurbo);
    await expect(rideStatus(page)).toContainText(
      withTurbo ? "The Turbo is connected" : "No Turbo is connected",
    );

    const resume = page.getByRole("button", { name: "Resume", exact: true });
    const discard = page.getByRole("button", { name: "Discard…" });
    for (const control of [resume, discard]) {
      await expect(control).toBeVisible();
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeEnabled();
    }

    const width = page.viewportSize()?.width ?? 0;
    const faults = await page.evaluate((vw) => {
      const out: string[] = [];
      const root = document.documentElement;
      if (root.scrollWidth > root.clientWidth)
        out.push("page scrolls sideways");
      const rects: { n: string; r: DOMRect }[] = [];
      const floating = (el: Element) => el.closest(".control-bar") !== null;
      for (const c of document.querySelectorAll("main button, main input")) {
        const r = c.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const n = (c.getAttribute("aria-label") ?? c.textContent ?? "").trim();
        if (r.left < -1 || r.right > vw + 1) out.push(`${n} outside screen`);
        if (c instanceof HTMLElement && c.scrollWidth > c.clientWidth + 1)
          out.push(`${n} cuts off its content`);
        if (!floating(c)) rects.push({ n, r });
      }
      for (const [i, a] of rects.entries())
        for (const b of rects.slice(i + 1))
          if (
            a.r.left < b.r.right - 1 &&
            b.r.left < a.r.right - 1 &&
            a.r.top < b.r.bottom - 1 &&
            b.r.top < a.r.bottom - 1
          )
            out.push(`${a.n} overlaps ${b.n}`);
      return out;
    }, width);
    expect(faults).toEqual([]);

    await discard.click();
    await page
      .getByRole("button", { name: "Discard Ride", exact: true })
      .click();
    await expect(page.getByText("Ride discarded.")).toBeVisible();
  });
}
