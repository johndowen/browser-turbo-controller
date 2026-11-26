import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openMusicPanel,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

const KEY = "turbo-ride-music-dock-position";

const box = async (page: Page) => {
  const b = await page.locator(".ride-dock").boundingBox();
  if (!b) throw new Error("no dock");
  return b;
};

async function rideWithDock(page: Page) {
  await completeSetup(page);
  await saveWorkout(page, "Dock ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-dock")).toBeVisible();
}

const inView = async (page: Page) => {
  const b = await box(page);
  const v = page.viewportSize();
  if (!v) throw new Error("no viewport");
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(v.width + 0.5);
  expect(b.y + b.height).toBeLessThanOrEqual(v.height + 0.5);
};

test("a missing or unreadable saved position puts the player in the lower-right corner", async ({
  page,
}) => {
  await page.addInitScript((k) => localStorage.setItem(k, "{broken"), KEY);
  await rideWithDock(page);
  const b = await box(page);
  const v = page.viewportSize();
  expect(v && b.x + b.width).toBeGreaterThan((v?.width ?? 0) - 24);
  expect(v && b.y).toBeGreaterThan((v?.height ?? 0) / 2);
  await inView(page);
});

test("dragging the handle moves the player, which follows the pointer and is saved", async ({
  page,
}) => {
  await rideWithDock(page);
  const handle = page.getByRole("button", { name: "Move music player" });
  const h = await handle.boundingBox();
  const start = await box(page);
  if (!h) throw new Error("no handle");
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + h.width / 2 - 20, h.y + h.height / 2 - 120, {
    steps: 4,
  });
  const mid = await box(page);
  expect(Math.round(mid.y)).toBe(Math.round(start.y - 120));
  await page.mouse.up();
  const end = await box(page);
  expect(end.y).toBeLessThan(start.y);
  expect(
    await page.evaluate((k) => localStorage.getItem(k), KEY),
  ).not.toBeNull();
});

test("dragging past the edge keeps the player on the screen", async ({
  page,
}) => {
  await rideWithDock(page);
  const h = await page
    .getByRole("button", { name: "Move music player" })
    .boundingBox();
  if (!h) throw new Error("no handle");
  await page.mouse.move(h.x + 10, h.y + 10);
  await page.mouse.down();
  await page.mouse.move(-500, -500, { steps: 3 });
  await page.mouse.up();
  await inView(page);
  await expect.poll(() => controlsCoveredByPlayer(page)).toEqual([]);
});

test("the player never sits on a button, by default or after a drag to the corner", async ({
  page,
}) => {
  await rideWithDock(page);
  await expect.poll(() => controlsCoveredByPlayer(page)).toEqual([]);
  const h = await page
    .getByRole("button", { name: "Move music player" })
    .boundingBox();
  if (!h) throw new Error("no handle");
  await page.mouse.move(h.x + 10, h.y + 10);
  await page.mouse.down();
  await page.mouse.move(2, 2, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => controlsCoveredByPlayer(page)).toEqual([]);
});

test("arrow keys move the player when the handle has focus, the position is remembered, and the panel opens on the side with room", async ({
  page,
}) => {
  await rideWithDock(page);
  const handle = page.getByRole("button", { name: "Move music player" });
  await handle.focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowLeft");
  const before = await box(page);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowLeft");
  const after = await box(page);
  expect(Math.round(before.y - after.y)).toBe(16);
  expect(Math.round(before.x - after.x)).toBe(16);
  const saved = await page.evaluate((k) => localStorage.getItem(k), KEY);
  expect(saved).not.toBeNull();
  await openMusicPanel(page);
  const panel = await page
    .getByRole("region", { name: "Music and Coach" })
    .boundingBox();
  expect(panel && panel.y + panel.height).toBeLessThanOrEqual(after.y);
  await page.getByRole("button", { name: "Close" }).click();
  for (let i = 0; i < 80; i++) await page.keyboard.press("ArrowUp");
  await handle.focus();
  for (let i = 0; i < 60; i++) await page.keyboard.press("ArrowUp");
  await openMusicPanel(page);
  const top = await box(page);
  const below = await page
    .getByRole("region", { name: "Music and Coach" })
    .boundingBox();
  const v = page.viewportSize();
  const vh = v?.height ?? 0;
  if (top.y + top.height / 2 > vh / 2) {
    expect(below && below.y + below.height).toBeLessThanOrEqual(top.y + 0.5);
  } else {
    expect(below?.y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(below && below.y + below.height).toBeLessThanOrEqual(vh + 0.5);
  }
});

test("the player is fully visible after a resize", async ({ page }) => {
  await rideWithDock(page);
  await page.getByRole("button", { name: "Move music player" }).focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowLeft");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowUp");
  const placed = await box(page);
  const saved = await page.evaluate((k) => localStorage.getItem(k), KEY);
  expect(saved).not.toBeNull();
  const v = page.viewportSize();
  if (!v) throw new Error("no viewport");
  await page.setViewportSize({ width: v.height, height: v.width });
  await inView(page);
  await page.setViewportSize(v);
  expect(placed.y).toBeGreaterThan(0);
});

test("moving the player does not stop the Ride", async ({ page }) => {
  await rideWithDock(page);
  const clock = page.locator(".ride-pill").first();
  await page.getByRole("button", { name: "Move music player" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect(clock).toBeVisible();
  await expect(page.locator(".ride-dock")).toBeVisible();
});

test("a saved position is where the player appears after a reload", async ({
  page,
}) => {
  await rideWithDock(page);
  await page.getByRole("button", { name: "Move music player" }).focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowLeft");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowUp");
  const placed = await box(page);
  await page.reload();
  await completeSetup(page);
  await saveWorkout(page, "Dock ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-dock")).toBeVisible();
  const after = await box(page);
  expect(Math.round(after.x)).toBe(Math.round(placed.x));
  expect(Math.abs(after.y - placed.y)).toBeLessThanOrEqual(1);
});

async function controlsCoveredByPlayer(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const dock = document.querySelector(".ride-dock__pill");
    if (!dock) return ["no player"];
    const d = dock.getBoundingClientRect();
    const out: string[] = [];
    for (const c of document.querySelectorAll(
      "button, a[href], input, select, textarea",
    )) {
      if (dock.closest(".ride-dock")?.contains(c)) continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (
        d.left < r.right - 1 &&
        r.left < d.right - 1 &&
        d.top < r.bottom - 1 &&
        r.top < d.bottom - 1
      )
        out.push((c.textContent ?? "").trim());
    }
    return out;
  });
}

test("a saved position over a control is not restored onto it", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Dock ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-dock")).toBeVisible();
  const target = await page
    .getByRole("button", { name: "Hide" })
    .first()
    .boundingBox();
  if (!target) throw new Error("no control");
  await page.evaluate(
    ({ k, x, y }) => localStorage.setItem(k, JSON.stringify({ x, y })),
    { k: KEY, x: target.x, y: target.y },
  );
  await page.reload();
  await completeSetup(page);
  await saveWorkout(page, "Dock ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-dock")).toBeVisible();
  await expect.poll(() => controlsCoveredByPlayer(page)).toEqual([]);
});

test("with timers frozen and the Simulator open, the player never intercepts a click on a Ride control", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Dock ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-dock")).toBeVisible();
  await simulator(page).locator("summary").click();
  await page
    .getByRole("button", { name: "Drop Turbo", exact: true })
    .scrollIntoViewIfNeeded();
  await expect.poll(() => controlsCoveredByPlayer(page)).toEqual([]);
});

for (const panel of ["closed", "open"] as const) {
  test(`with the Simulator open and the music panel ${panel}, the player never intercepts a click on a Ride control`, async ({
    page,
  }) => {
    await rideWithDock(page);
    await simulator(page).locator("summary").click();
    if (panel === "open") await openMusicPanel(page);
    await expect.poll(() => controlsCoveredByPlayer(page)).toEqual([]);
  });
}
