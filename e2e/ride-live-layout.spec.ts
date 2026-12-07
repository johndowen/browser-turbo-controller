import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

const _LABELS = [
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
