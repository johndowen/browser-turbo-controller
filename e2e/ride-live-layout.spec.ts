import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  layoutFaults,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

const LABELS = [
  /^Speed$|^Distance$/,
  "Average power",
  "Work",
  "Elapsed",
  "To go",
];

async function openRide(page: Page, text = "-10m 60%\n-10m 90%") {
  await completeSetup(page);
  await saveWorkout(page, "Live layout", text);
  await openSimulatedRide(page);
  await expect(page.locator(".ride-grid9 .ride-pill")).toHaveCount(5);
}

async function pedal(page: Page) {
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.waitForTimeout(1500);
}

test("the gauge is centred and the chart keeps its proportions", async ({
  page,
}) => {
  await openRide(page);
  await pedal(page);
  const { screen, dial, live } = await page.evaluate(() => {
    const box = (s: string) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return r ? { left: r.left, width: r.width, height: r.height } : null;
    };
    return {
      screen: document.documentElement.clientWidth,
      dial: box(".ride-live .ride-dial"),
      live: box(".ride-live__chart svg"),
    };
  });
  if (!dial || !live) throw new Error("missing gauge or chart");
  expect(Math.abs(dial.left + dial.width / 2 - screen / 2)).toBeLessThan(2);
  const view = await page.locator(".ride-live__chart svg").evaluate((svg) => {
    if (!(svg instanceof SVGSVGElement)) return { width: 0, height: 0 };
    const v = svg.viewBox.baseVal;
    return { width: v.width, height: v.height };
  });
  expect(
    Math.abs(view.width / view.height - live.width / live.height),
  ).toBeLessThan(0.03);
  expect(
    await page
      .locator(".ride-live__chart svg")
      .getAttribute("preserveAspectRatio"),
  ).not.toBe("none");
  const legend = page.getByTestId("wk-graph-legend").locator("text").first();
  if (await legend.count()) {
    const m = await legend.evaluate((t) => {
      const ctm = t instanceof SVGGraphicsElement ? t.getScreenCTM() : null;
      return ctm ? { a: ctm.a, d: ctm.d } : null;
    });
    expect(Math.abs((m?.a ?? 1) / (m?.d ?? 1) - 1)).toBeLessThan(0.02);
  }
});

test("five pills sit in three columns and two rows under the Lap line", async ({
  page,
}) => {
  await openRide(page);
  const pills = page.locator(".ride-grid9 .ride-pill");
  for (const [i, label] of LABELS.entries())
    await expect(pills.nth(i).locator(".ride-pill-label")).toHaveText(label);
  const boxes = await pills.evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, bottom: r.bottom };
    }),
  );
  const lefts = new Set(boxes.map((b) => Math.round(b.left)));
  const tops = new Set(boxes.map((b) => Math.round(b.top)));
  expect(lefts.size).toBe(3);
  expect(tops.size).toBe(2);
  const line = await page.locator(".ride-lapline").boundingBox();
  const dial = await page.locator(".ride-live .ride-dial").boundingBox();
  if (!line || !dial) throw new Error("missing");
  expect(line.y).toBeGreaterThanOrEqual(dial.y + dial.height - 1);
  expect(line.y + line.height).toBeLessThanOrEqual((boxes[0]?.top ?? 0) + 1);
  await expect(page.locator(".ride-lapline")).toContainText("1 of 2");
  await expect(page.locator(".ride-lapline")).toContainText("W");
  expect(await layoutFaults(page), "Ride live").toEqual([]);
});

test("the Speed or Distance pill switches and is remembered, and Work still switches", async ({
  page,
}) => {
  await openRide(page);
  const pill = page.locator(".ride-grid9 .ride-pill").nth(0);
  await expect(pill).toContainText("Speed");
  await pill.click();
  await expect(pill).toContainText("Distance");
  expect(
    await page.evaluate(() => localStorage.getItem("turbo-distance-view")),
  ).toBe("distance");
  const work = page.getByRole("button", { name: /^Work in/ });
  const before = await work.getAttribute("aria-label");
  await work.click();
  expect(await work.getAttribute("aria-label")).not.toBe(before);
});

test("the gauge and pills are 90% opaque with readable text, running or paused", async ({
  page,
}) => {
  await openRide(page);
  const check = async () => {
    const out = await page.evaluate(() => {
      const parse = (c: string) =>
        (c.match(/[\d.]+/g) ?? []).map(Number).slice(0, 4);
      const lum = (rgb: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return (
          0.2126 * f(rgb[0] ?? 0) +
          0.7152 * f(rgb[1] ?? 0) +
          0.0722 * f(rgb[2] ?? 0)
        );
      };
      const page = parse(getComputedStyle(document.body).backgroundColor);
      return [
        ...document.querySelectorAll(
          ".ride-live .ride-dial, .ride-grid9 .ride-pill, .ride-lapline",
        ),
      ].map((el) => {
        const cs = getComputedStyle(el);
        const bg = parse(cs.backgroundColor);
        const alpha = Number(cs.opacity);
        const fg = parse(
          getComputedStyle(el.querySelector("b, output") ?? el).color,
        );
        const solid = bg.map(
          (v, i) => v * (bg[3] ?? 1) + (page[i] ?? 0) * (1 - (bg[3] ?? 1)),
        );
        const shown = solid.map(
          (v, i) => v * alpha + (page[i] ?? 0) * (1 - alpha),
        );
        const l1 = lum(fg);
        const l2 = lum(shown);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        return { alpha, ratio, bgAlpha: bg[3] ?? 1 };
      });
    });
    expect(out.length).toBe(7);
    for (const o of out) {
      expect(o.alpha).toBeCloseTo(0.9, 2);
      expect(o.bgAlpha).toBeGreaterThan(0);
      expect(o.ratio).toBeGreaterThanOrEqual(4.5);
    }
  };
  await check();
  await pedal(page);
  await check();
});

test("the ride controls are at the top by default, a moved position is kept, and nothing overlaps", async ({
  page,
}) => {
  await openRide(page);
  const bar = page.getByRole("region", { name: "Ride controls" });
  await expect(bar).toHaveClass(/control-bar--top/);
  const rects = async () =>
    page.evaluate(() => {
      const r = (s: string) =>
        document.querySelector(s)?.getBoundingClientRect();
      const bar = r(".control-bar");
      const live = r(".ride-live");
      const laps = r(".lap-table, .laps");
      return {
        bar: bar?.bottom ?? 0,
        live: live?.top ?? 0,
        laps: laps?.top ?? 0,
      };
    });
  await page.evaluate(() => window.scrollTo(0, 0));
  const top = await rects();
  expect(top.bar).toBeLessThanOrEqual(top.live + 1);
  await page.getByRole("button", { name: "Move controls" }).click();
  await expect(bar).toHaveClass(/control-bar--bottom/);
  expect(
    await page.evaluate(() => localStorage.getItem("turbo-ride-controls-dock")),
  ).toBe("bottom");
});

test("the Laps table is below the live view, starts closed, opens and can hide", async ({
  page,
}) => {
  await openRide(page);
  const live = await page.locator(".ride-live").boundingBox();
  const laps = await page.locator(".laps__head").boundingBox();
  if (!live || !laps) throw new Error("missing");
  expect(laps.y).toBeGreaterThanOrEqual(live.y + live.height - 1);
  await page.getByRole("button", { name: /^Show \d+ laps?/ }).click();
  await page.getByRole("button", { name: "Hide" }).click();
  await expect(
    page.getByRole("button", { name: /^Show \d+ laps?/ }),
  ).toBeVisible();
});
