import { expect, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import { completeSetup, mainMenu, saveWorkout } from "./helpers";

const SERIES = [
  ["power", ".wk-graph__power"],
  ["target", ".wk-graph__target"],
  ["hr", ".wk-graph__heart-rate"],
  ["cadence", ".wk-graph__cadence"],
  ["wbal", ".wk-graph__wbal"],
] as const;

async function startRide(page: import("@playwright/test").Page) {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await page.addInitScript(installFakeBluetooth, [
    { kind: "turbo", name: "E2E Turbo", watts: 180, cadence: 88 },
    { kind: "heart-rate-strap", name: "E2E Strap", bpm: 142 },
  ]);
  await completeSetup(page);
  await mainMenu(page)
    .getByRole("button", { name: "Devices", exact: true })
    .click();
  for (const kind of ["Turbo", "Heart-rate strap"]) {
    await page
      .locator(".devices__item")
      .filter({ hasText: kind })
      .getByRole("button", { name: "Pair", exact: true })
      .click();
  }
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Heart ride", "-10m 60%\n-10m 90%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await page
    .getByRole("button", { name: "Ride without music" })
    .click({ timeout: 2000 })
    .catch(() => undefined);
  await page.clock.runFor(5000);
}

for (const [width, height] of [
  [390, 844],
  [1280, 800],
  [1280, 720],
] as const) {
  test(`2328-S3 the legend is a list beside the chart at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await startRide(page);
    const rows = page.locator('[data-testid="wk-graph-legend"] li');
    await expect(rows).toHaveCount(5);
    expect(await rows.allInnerTexts()).toEqual([
      "Power",
      "Target",
      "HR (bpm)",
      "Cadence",
      "W′ bal",
    ]);
    const m = await page.evaluate(() => {
      const r = (e: Element | null) => e?.getBoundingClientRect() ?? null;
      const chart = document.querySelector(".ride-live__chart");
      const svg = document.querySelector(".ride-live__chart svg");
      const legend = document.querySelector('[data-testid="wk-graph-legend"]');
      const lis = [
        ...document.querySelectorAll('[data-testid="wk-graph-legend"] li'),
      ];
      return {
        chart: r(chart),
        svg: r(svg),
        legend: r(legend),
        vb: svg instanceof SVGSVGElement ? svg.viewBox.baseVal.width : 0,
        rows: lis.map((l) => ({
          rect: r(l),
          sw: l.scrollWidth,
          cw: l.clientWidth,
        })),
      };
    });
    const { chart, svg, legend } = m;
    if (!chart || !svg || !legend) throw new Error("missing boxes");
    expect(legend.left).toBeGreaterThanOrEqual(svg.right - 1);
    expect(legend.top).toBeGreaterThanOrEqual(chart.top - 1);
    expect(legend.bottom).toBeLessThanOrEqual(chart.bottom + 1);
    expect(Math.abs(svg.height - chart.height)).toBeLessThanOrEqual(1);
    expect(svg.width + legend.width).toBeLessThanOrEqual(chart.width + 1);
    expect(Math.abs(m.vb - svg.width)).toBeLessThanOrEqual(2);
    m.rows.forEach((row, i) => {
      if (i > 0)
        expect(row.rect?.top ?? 0).toBeGreaterThanOrEqual(
          (m.rows[i - 1]?.rect?.bottom ?? 0) - 0.5,
        );
      expect(row.sw).toBeLessThanOrEqual(row.cw);
    });
    if (width === 1280 && height === 800) {
      await page.mouse.move(svg.right - 13, svg.top + svg.height / 2);
      await expect(page.locator('[role="tooltip"] b')).toHaveText(/^19:5\d$/);
    }
  });
}

test("2328-S4 each key has the colour of its line in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startRide(page);
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => {
      document.documentElement.dataset.theme = t;
    }, theme);
    const pairs = await page.evaluate(
      (series) => {
        return series.map(([id, line]) => {
          const key = document.querySelector(
            `[data-series="${String(id)}"] .wk-graph__key`,
          );
          const path = document.querySelector(String(line));
          return [
            key ? getComputedStyle(key).backgroundColor : null,
            path ? getComputedStyle(path).stroke : null,
          ];
        });
      },
      SERIES.map((s) => [...s]),
    );
    for (const [key, stroke] of pairs) {
      expect(key, theme).not.toBeNull();
      expect(key, theme).toBe(stroke);
    }
  }
});
