import { expect, type Page, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import { completeSetup, mainMenu, saveWorkout } from "./helpers";

const TURBO = { kind: "turbo", name: "E2E Turbo", watts: 180, cadence: 88 };
const STRAP = { kind: "heart-rate-strap", name: "E2E Strap", bpm: 142 };

async function rideAndHover(
  page: Page,
  devices: object[],
  pairKinds: string[],
  needle: string,
) {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await page.addInitScript(installFakeBluetooth, devices);
  await completeSetup(page);
  await mainMenu(page)
    .getByRole("button", { name: "Devices", exact: true })
    .click();
  for (const kind of pairKinds) {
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
  await expect(page.getByTestId("wk-graph-legend")).toBeVisible();
  const graph = page
    .getByTestId("wk-graph-legend")
    .locator("xpath=ancestor::*[contains(@class,'wk-graph')][1]");
  await graph.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.evaluate(() => window.scrollBy(0, -200));
  const box = await graph.boundingBox();
  if (!box) throw new Error("graph has no box");
  await expect(async () => {
    await page.clock.runFor(2000);
    for (let row = 0.02; row < 1; row += 0.06) {
      for (let offset = 34; offset < 64; offset += 1) {
        await page.mouse.move(box.x + offset, box.y + box.height * row);
        if (
          (await page.getByRole("tooltip").allInnerTexts())
            .join()
            .includes(needle)
        )
          return;
      }
    }
    throw new Error(`no ridden second showed ${needle}`);
  }).toPass({ timeout: 30_000, intervals: [250, 500, 1000] });
  return page.locator('[role="tooltip"] [data-testid="wk-tip-series"] li');
}

async function fitsViewport(page: Page) {
  const tip = await page.getByRole("tooltip").boundingBox();
  const vp = page.viewportSize();
  if (!tip || !vp) throw new Error("no tooltip box");
  return (
    tip.x >= 0 &&
    tip.y >= 0 &&
    tip.x + tip.width <= vp.width &&
    tip.y + tip.height <= vp.height
  );
}

async function rowsStack(rows: ReturnType<Page["locator"]>) {
  const boxes = await rows.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }),
  );
  return boxes.every(
    (b, i) => i === 0 || b.top >= (boxes[i - 1]?.bottom ?? 0) - 0.01,
  );
}

test("2329-S1 hovering lists every series value one per line with its colour key", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const rows = await rideAndHover(
    page,
    [TURBO, STRAP],
    ["Turbo", "Heart-rate strap"],
    "142 bpm",
  );
  const texts = (await rows.allInnerTexts()).map((t) => t.trim());
  expect(texts).toHaveLength(5);
  expect(texts[0]).toBe("Power 180 W");
  expect(texts[1]).toMatch(/^Target \d+ W$/);
  expect(texts[2]).toBe("HR (bpm) 142 bpm");
  expect(texts[3]).toBe("Cadence 88 rpm");
  expect(texts[4]).toMatch(/^W′ bal \d+\.\d kJ$/);
  const ids = ["power", "target", "hr", "cadence", "wbal"];
  expect(
    await rows.evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-series")),
    ),
  ).toEqual(ids);
  for (const id of ids) {
    const tipKey = await rows
      .locator(".wk-graph__key")
      .and(page.locator(`[data-series="${id}"] .wk-graph__key`))
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const legendKey = await page
      .locator(
        `[data-testid="wk-graph-legend"] [data-series="${id}"] .wk-graph__key`,
      )
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(tipKey).toBe(legendKey);
  }
  const text = await page.getByRole("tooltip").textContent();
  expect(text).not.toContain("ridden");
  expect(text).not.toContain("heart rate");
});

for (const [w, h] of [
  [1280, 720],
  [390, 844],
] as const) {
  test(`2329-S2 the tooltip rows stack and stay inside the viewport at ${w}x${h}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    const rows = await rideAndHover(
      page,
      [TURBO, STRAP],
      ["Turbo", "Heart-rate strap"],
      "142 bpm",
    );
    expect(await rowsStack(rows)).toBe(true);
    expect(await fitsViewport(page)).toBe(true);
    if (w === 390) {
      const svg = await page.locator(".wk-graph__svg").first().boundingBox();
      if (!svg) throw new Error("no svg");
      await page.mouse.move(svg.x + svg.width - 14, svg.y + svg.height / 2);
      await expect(page.getByRole("tooltip")).toBeVisible();
      expect(await fitsViewport(page)).toBe(true);
    }
  });
}

test("2329-S3 a series with no value is left out of the tooltip", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const rows = await rideAndHover(page, [TURBO], ["Turbo"], "180 W");
  expect(
    await rows.evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-series")),
    ),
  ).toEqual(["power", "target", "cadence", "wbal"]);
});
