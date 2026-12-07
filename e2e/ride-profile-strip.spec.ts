import { expect, test } from "@playwright/test";
import { completeSetup, openSimulatedRide, saveWorkout } from "./helpers";

for (const [name, width, height] of [
  ["1280x720", 1280, 720],
  ["390x844", 390, 844],
] as const) {
  test(`1023-S1 the Workout profile is a full-width strip below the nine pills with nothing over it at ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await completeSetup(page);
    await saveWorkout(page, "Profile strip", "-10m 60%\n-10m 90%");
    await openSimulatedRide(page);
    await expect(page.locator(".ride-grid9 .ride-pill")).toHaveCount(9);
    const boxes = await page.evaluate(() => {
      const r = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
      };
      const one = (s: string) => {
        const e = document.querySelector(s);
        return e ? r(e) : null;
      };
      return {
        live: one(".ride-live"),
        chart: one(".ride-live__chart"),
        svg: one(".ride-live__chart svg"),
        over: [
          ".ride-live .ride-dial",
          ".ride-lapline",
          ...Array.from(
            { length: 9 },
            (_, i) => `.ride-grid9 .ride-pill:nth-child(${i + 1})`,
          ),
        ].map(one),
      };
    });
    const { live, chart, svg } = boxes;
    if (!live || !chart || !svg) throw new Error("missing live view or chart");
    expect(Math.abs(chart.left - live.left)).toBeLessThan(2);
    expect(Math.abs(chart.right - live.right)).toBeLessThan(2);
    expect(svg.bottom - svg.top).toBeGreaterThan(40);
    expect(boxes.over.length).toBe(11);
    for (const b of boxes.over) {
      if (!b) throw new Error("missing gauge, pill or Lap line");
      expect(b.bottom).toBeLessThanOrEqual(chart.top + 1);
    }
  });
}
