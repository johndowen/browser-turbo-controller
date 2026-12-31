import { expect, type Page, test } from "@playwright/test";
import { completeSetup, openSimulatedRide, saveWorkout } from "./helpers";

async function openRide(page: Page) {
  await completeSetup(page);
  await saveWorkout(page, "Mockup", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
}

type Box = { x: number; y: number; w: number; h: number };
const box = (page: Page, sel: string) =>
  page.evaluate((s): Box | null => {
    const e = document.querySelector(s);
    if (!e) return null;
    const b = e.getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }, sel);

for (const [name, width, height, dial, big, label, gap, bar] of [
  ["1280x800", 1280, 800, 400, 40, 14, 12, 56],
  ["390x844", 390, 844, 260, 28, 12, 8, 48],
] as const) {
  test(`1079-S1 S2 S3 S4 S5 the Ride screen has a big gauge, spaced tiles and a labelled bottom bar at ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openRide(page);
    const d = await box(page, ".ride-live .ride-dial");
    const side = await box(page, ".ride-live__side");
    const tiles = await box(page, ".ride-vitals");
    if (!d || !side || !tiles) throw new Error("missing");
    expect(d.w).toBeGreaterThanOrEqual(dial);
    if (width >= 1024) expect(side.x).toBeGreaterThanOrEqual(d.x + d.w);
    else expect(tiles.y).toBeGreaterThanOrEqual(d.y + d.h);
    const sizes = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          ".ride-vitals .ride-pill, .ride-grid9 .ride-pill",
        ),
      ).map((p) => {
        const vital = p.closest(".ride-vitals") !== null;
        const numEl = p.querySelector("b");
        const labEl = p.querySelector(".ride-pill-label");
        if (!numEl || !labEl) throw new Error("missing tile parts");
        const r = p.getBoundingClientRect();
        return {
          x: r.x,
          y: r.y,
          r: r.right,
          b: r.bottom,
          h: r.height,
          vital,
          num: parseFloat(getComputedStyle(numEl).fontSize),
          lab: parseFloat(getComputedStyle(labEl).fontSize),
        };
      }),
    );
    for (const s of sizes) {
      expect(s.num).toBeGreaterThanOrEqual(s.vital ? big : 28);
      expect(s.lab).toBeGreaterThanOrEqual(label);
    }
    for (const a of sizes) {
      const row = sizes.filter((b) => b !== a && Math.abs(a.y - b.y) < 2);
      for (const b of row) expect(Math.abs(a.h - b.h)).toBeLessThan(1);
      const next = row.filter((b) => b.x > a.x).sort((p, q) => p.x - q.x)[0];
      if (next) expect(next.x - a.r).toBeCloseTo(gap, 0);
    }
    const bottom = await page.evaluate(() => {
      const barEl = document.querySelector(".control-bar");
      if (!barEl) throw new Error("missing control bar");
      const buttons = Array.from(barEl.querySelectorAll("button")).map((b) => ({
        t: b.textContent?.trim() ?? "",
        w: b.getBoundingClientRect().width,
        h: b.getBoundingClientRect().height,
        y: b.getBoundingClientRect().y,
      }));
      return { buttons, barTop: barEl.getBoundingClientRect().y };
    });
    const named = bottom.buttons.filter((b) => b.t !== "" && b.h > 0);
    for (const b of named) expect(b.h, b.t).toBeGreaterThanOrEqual(bar);
    const widest = [...named].sort((a, b) => b.w - a.w)[0];
    expect(widest?.t).toMatch(/Start|Pause|Resume/);
    const rows = new Set(
      bottom.buttons.filter((b) => b.h > 0).map((b) => Math.round(b.y / 20)),
    );
    expect(rows.size).toBeLessThanOrEqual(2);
    const back = await page
      .getByRole("button", { name: "Library" })
      .boundingBox();
    expect(back?.height ?? 0).toBeGreaterThanOrEqual(44);
    const reopen = await page.locator(".sidebar-reopen").boundingBox();
    if (width >= 1024 && reopen && back)
      expect(back.x - (reopen.x + reopen.width)).toBeGreaterThanOrEqual(12);
    const dockBox = await box(page, ".control-bar");
    expect((dockBox?.y ?? 0) + (dockBox?.h ?? 0)).toBeGreaterThan(height - 30);
  });
}

test("1079-S6 the chart is the full width and 180px tall with its legend beside it at 1280x800", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openRide(page);
  const chart = await box(page, ".ride-live__chart svg");
  const main = await box(page, ".ride-live");
  expect(chart?.h ?? 0).toBeGreaterThanOrEqual(180);
  const legend = await box(page, '[data-testid="wk-graph-legend"]');
  expect((chart?.w ?? 0) + (legend?.w ?? 0)).toBeGreaterThanOrEqual(
    (main?.w ?? 1) - 2,
  );
  expect(legend?.x ?? 0).toBeGreaterThanOrEqual(
    (chart?.x ?? 0) + (chart?.w ?? 0) - 1,
  );
});
