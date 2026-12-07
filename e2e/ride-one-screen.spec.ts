import { expect, test } from "@playwright/test";
import { completeSetup, openSimulatedRide, saveWorkout } from "./helpers";

async function openRide(page: import("@playwright/test").Page) {
  await completeSetup(page);
  await saveWorkout(page, "One screen", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-grid9 .ride-pill")).toHaveCount(5);
}

for (const [name, width, height] of [
  ["390x844", 390, 844],
  ["1280x720", 1280, 720],
] as const) {
  test(`1042-S2 the controls, gauge, Lap line, five pills and profile chart are inside the viewport and the chart is taller than 5rem at ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openRide(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const boxes = await page.evaluate(() => {
      const r = (s: string) => {
        const e = document.querySelector(s);
        if (!e) return null;
        const b = e.getBoundingClientRect();
        return {
          s,
          top: b.top,
          bottom: b.bottom,
          left: b.left,
          right: b.right,
        };
      };
      return [
        ".control-bar",
        ".ride-live .ride-dial",
        ".ride-lapline",
        ...Array.from(
          { length: 5 },
          (_, i) => `.ride-grid9 .ride-pill:nth-child(${i + 1})`,
        ),
        ".ride-live__chart svg",
      ].map(r);
    });
    for (const b of boxes) {
      if (!b) throw new Error("missing element");
      expect(b.top, b.s).toBeGreaterThanOrEqual(-0.5);
      expect(b.left, b.s).toBeGreaterThanOrEqual(-0.5);
      expect(b.bottom, b.s).toBeLessThanOrEqual(height + 0.5);
      expect(b.right, b.s).toBeLessThanOrEqual(width + 0.5);
    }
    const chart = boxes[boxes.length - 1];
    expect((chart?.bottom ?? 0) - (chart?.top ?? 0)).toBeGreaterThan(80);
  });
}

test("1024-S2 pill values are at least 28px and To go too at 1280x720", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await openRide(page);
  const sizes = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".ride-grid9 .ride-pill")).map(
      (p) => ({
        label: p.querySelector(".ride-pill-label")?.textContent ?? "",
        size: parseFloat(getComputedStyle(p.querySelector("b") ?? p).fontSize),
      }),
    ),
  );
  expect(sizes.length).toBe(5);
  for (const s of sizes) expect(s.size, s.label).toBeGreaterThanOrEqual(28);
  const labels = sizes.map((s) => s.label);
  expect(labels).toContain("To go");
});
