import { expect, type Page, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import { saveWorkout } from "./helpers";

const SIZES = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];

const ride = async (page: Page) => {
  await page.addInitScript(installFakeBluetooth, [
    { kind: "turbo", name: "E2E Turbo", watts: 180, cadence: 88 },
    { kind: "heart-rate-strap", name: "E2E Strap", bpm: 142 },
  ]);
  await page.goto("/");
  await saveWorkout(page, "Legend ride", "-10m 60%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  for (const label of ["Turbo", "Heart-rate strap"]) {
    await page
      .locator(".preride-device")
      .filter({ has: page.locator("b", { hasText: new RegExp(`^${label}$`) }) })
      .getByRole("button", { name: "Pair", exact: true })
      .click();
  }
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await page
    .getByRole("button", { name: "Ride without music" })
    .click({ timeout: 2000 })
    .catch(() => undefined);
  await expect(page.getByTestId("wk-graph-legend")).toBeVisible();
};

const boxOf = async (loc: ReturnType<Page["locator"]>) => {
  const box = await loc.boundingBox();
  if (!box) throw new Error("no box");
  return box;
};

for (const size of SIZES) {
  test(`1540-S3 the legend sits beside the chart at ${size.width} wide`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await ride(page);
    const svg = await boxOf(page.locator(".ride-live__chart svg"));
    const chart = await boxOf(page.locator(".ride-live__chart"));
    const legend = await boxOf(page.getByTestId("wk-graph-legend"));
    expect(legend.x).toBeGreaterThanOrEqual(svg.x + svg.width - 1);
    expect(legend.x).toBeGreaterThanOrEqual(chart.x - 1);
    expect(legend.y).toBeGreaterThanOrEqual(chart.y - 1);
    expect(legend.x + legend.width).toBeLessThanOrEqual(
      chart.x + chart.width + 1,
    );
    expect(legend.y + legend.height).toBeLessThanOrEqual(
      chart.y + chart.height + 1,
    );
    expect(Math.abs(svg.height - chart.height)).toBeLessThanOrEqual(1);
  });

  test(`1540-S4 the cursor follows the pointer and the legend shows no tooltip at ${size.width} wide`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await ride(page);
    const svg = await boxOf(page.locator(".ride-live__chart svg"));
    for (const share of [0.25, 0.75]) {
      const mx = svg.x + svg.width * share;
      await page.mouse.move(mx, svg.y + svg.height / 2);
      const cursor = await boxOf(page.locator(".wk-graph__cursor"));
      expect(Math.abs(cursor.x - mx)).toBeLessThanOrEqual(2);
    }
    const legend = await boxOf(page.getByTestId("wk-graph-legend"));
    await page.mouse.move(
      legend.x + legend.width / 2,
      legend.y + legend.height / 2,
    );
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  });
}
