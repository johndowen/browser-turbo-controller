import { expect, type Page, test } from "@playwright/test";
import { completeSetup, openSimulatedRide, saveWorkout } from "./helpers";

type Box = { x: number; y: number; w: number; h: number };
const box = (page: Page, sel: string) =>
  page.evaluate((s): Box | null => {
    const e = document.querySelector(s);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }, sel);

for (const [name, width, height] of [
  ["1280x800", 1280, 800],
  ["390x844", 390, 844],
] as const) {
  test(`1084-S1 the Lap time and the word remaining are centred under the gauge at ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await completeSetup(page);
    await saveWorkout(page, "Mockup", "-10m 60%\n-10m 90%");
    await openSimulatedRide(page);
    const d = await box(page, ".ride-live .ride-dial");
    const t = await box(page, ".ride-dial-lap");
    const w = await box(page, ".ride-dial-lap-word");
    if (!d || !t || !w) throw new Error("missing");
    const centre = d.x + d.w / 2;
    expect(Math.abs(t.x + t.w / 2 - centre)).toBeLessThanOrEqual(2);
    expect(Math.abs(w.x + w.w / 2 - centre)).toBeLessThanOrEqual(2);
    expect(t.y).toBeGreaterThanOrEqual(d.y);
    expect(w.y).toBeGreaterThanOrEqual(t.y + t.h - 1);
    expect(w.y).toBeLessThan(t.y + t.h + 12);
  });
}
