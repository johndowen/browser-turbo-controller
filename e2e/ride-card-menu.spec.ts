import { expect, type Page, test } from "@playwright/test";
import { completeSetup, layoutFaults, mainMenu } from "./helpers";

const RIDE_LINES = (start: number) => [
  {
    type: "ride-start",
    ts: start,
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    steps: [
      {
        line: 2,
        label: "Warmup",
        durationSeconds: 120,
        target: { kind: "steady", value: 100, unit: "w" },
        repetition: null,
      },
    ],
    heartRateStrap: false,
    powerMeter: false,
    speedModel: {
      riderWeight: 75,
      bikeMass: 9,
      cda: 0.32,
      crr: 0.004,
      airDensity: 1.2,
      drivetrainEfficiency: 0.975,
    },
  },
  { type: "pedal", ts: start + 1000 },
  ...[2, 3, 4, 5, 6].map((s) => ({
    type: "sample",
    ts: start + s * 1000,
    power: 100,
    heartRate: null,
    cadence: 90,
    target: 100,
    adjustment: 0,
    speed: 7.263,
    distance: 7.26 * (s - 1),
  })),
  { type: "finish", ts: start + 6000 },
];

const seed = async (page: Page, id: string, start: number) => {
  await page.evaluate(
    async ({ id, lines }: { id: string; lines: unknown[] }) => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const o = indexedDB.open("browser-turbo-controller");
        o.onsuccess = () => res(o.result);
        o.onerror = () => rej(o.error);
      });
      const tx = db.transaction("rideLines", "readwrite");
      const s = tx.objectStore("rideLines");
      for (const [seq, l] of lines.entries())
        s.put({ ride: id, seq, line: JSON.stringify(l) });
      await new Promise((res) => {
        tx.oncomplete = res;
      });
    },
    { id, lines: RIDE_LINES(start) },
  );
};

const weekDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset);
  return d.setHours(8, 0, 0, 0);
};

const daysSinceMonday = () => (new Date().getDay() + 6) % 7;

const openCalendar = async (
  page: Page,
  size: { width: number; height: number },
) => {
  await page.setViewportSize(size);
  await completeSetup(page);
  await seed(
    page,
    "card-first",
    size.width < 600 ? weekDay(daysSinceMonday()) : weekDay(0),
  );
  await seed(
    page,
    "card-last",
    size.width < 600 ? weekDay(daysSinceMonday()) : weekDay(6),
  );
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("button", { name: "Actions for Sweet" }),
  ).toHaveCount(2);
  if (size.width < 600) {
    const phoneCard = page
      .locator(".calendar-day .calendar-phone-ride")
      .first();
    await expect(phoneCard).toHaveCSS("padding-left", "20px");
    await expect(phoneCard.locator("svg.calendar-graph")).toHaveCSS(
      "height",
      "150px",
    );
    await expect(phoneCard.locator(".ride-card-numbers dd").first()).toHaveCSS(
      "font-size",
      "26px",
    );
  }
};

const PHONE = { width: 390, height: 800 };

test("2160-S3 the phone Ride card is large, with its numbers and 28px between cards", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  const card = page.locator(".calendar-day .calendar-phone-ride").first();
  const css = (sel: string, prop: string) =>
    card
      .locator(sel)
      .first()
      .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  const own = (prop: string) =>
    card.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  expect(await own("border-top-width")).toBe("0px");
  expect(await own("padding-left")).toBe("20px");
  expect(await own("padding-right")).toBe("20px");
  expect(await css(".ride-card-title b", "font-size")).toBe("24px");
  expect((await card.locator("svg.calendar-graph").boundingBox())?.height).toBe(
    150,
  );
  for (const dd of await card.locator(".ride-card-numbers dd").all()) {
    expect(await dd.evaluate((e) => getComputedStyle(e).fontSize)).toBe("26px");
    expect(await dd.evaluate((e) => getComputedStyle(e).fontWeight)).toBe(
      "600",
    );
  }
  for (const [theme, colour] of [
    ["dark", "rgb(154, 161, 180)"],
    ["light", "rgb(84, 93, 112)"],
  ] as const) {
    await page.evaluate(
      (t) => document.documentElement.setAttribute("data-theme", t),
      theme,
    );
    for (const dt of await card.locator(".ride-card-numbers dt").all()) {
      expect(await dt.evaluate((e) => getComputedStyle(e).fontSize)).toBe(
        "14px",
      );
      expect(await dt.evaluate((e) => getComputedStyle(e).color)).toBe(colour);
    }
  }
  const hosts = page.locator(".calendar-day .ride-menu-host");
  const a = await hosts.nth(0).boundingBox();
  const b = await hosts.nth(1).boundingBox();
  if (!a || !b) throw new Error("no Ride boxes");
  expect(b.y - (a.y + a.height)).toBe(28);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2160-S4 tapping the phone Ride card opens the Ride; the menu button still opens the menu", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  const menu = page.getByRole("menu", { name: "Actions for Sweet" });
  await expect(menu).toHaveCount(0);
  await page.locator(".calendar-day .calendar-phone-ride").first().click();
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Actions for Sweet" }).first().click();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Open",
    "Ride today",
    "Download .fit",
    "Upload to intervals.icu",
    "Strava upload page",
    "Delete…",
  ]);
});

test("2182-S3 the phone Calendar is calm, edge to edge, labels above numbers", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  await expect(page.locator(".screen-header__account")).toHaveCount(0);
  await expect(page.locator(".plan-calendar")).toBeHidden();
  await expect(page.locator(".calendar-week-total")).toHaveCount(0);
  await expect(page.locator(".calendar-week-line").first()).toBeVisible();
  expect(
    await page
      .locator(".calendar-week")
      .first()
      .evaluate((e) => getComputedStyle(e).borderTopWidth),
  ).toBe("0px");
  const card = page.locator(".calendar-day .calendar-phone-ride").first();
  const box = await card.boundingBox();
  const client = await page.evaluate(
    () => document.documentElement.clientWidth,
  );
  if (!box) throw new Error("no card");
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x).toBeLessThanOrEqual(1);
  expect(box.x + box.width).toBeGreaterThanOrEqual(client - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(client);
  const row = card.locator("div").filter({ hasText: "Time" }).first();
  const dt = await row.locator("dt", { hasText: "Time" }).boundingBox();
  const dd = await row.locator("dd").boundingBox();
  if (!dt || !dd) throw new Error("no Time row");
  expect(dt.y + dt.height).toBeLessThanOrEqual(dd.y);
  await page
    .locator('header.screen-header summary[aria-label="More actions"]')
    .click();
  await page.getByRole("button", { name: "Plan a Workout" }).click();
  await expect(page.locator(".plan-calendar")).toBeVisible();
  await page.locator(".plan-calendar__toggle").click();
  await expect(page.locator(".plan-calendar")).toBeHidden();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(await layoutFaults(page)).toEqual([]);
});
