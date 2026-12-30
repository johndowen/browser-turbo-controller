import { expect, type Locator, type Page, test } from "@playwright/test";
import { completeSetup, fakeAccount, layoutFaults, mainMenu } from "./helpers";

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
  extra: ReadonlyArray<readonly [string, number]> = [],
  buttons = 2 + extra.length,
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
  for (const [id, start] of extra) await seed(page, id, start);
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("button", { name: "Actions for Sweet" }),
  ).toHaveCount(buttons);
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
  await expect(card).toHaveCSS("border-top-width", "0px");
  await expect(card).toHaveCSS("padding-left", "20px");
  await expect(card).toHaveCSS("padding-right", "20px");
  await expect(card.locator(".ride-card-title b").first()).toHaveCSS(
    "font-size",
    "24px",
  );
  await expect
    .poll(
      async () =>
        (await card.locator("svg.calendar-graph").boundingBox())?.height,
    )
    .toBe(150);
  for (const dd of await card.locator(".ride-card-numbers dd").all()) {
    await expect(dd).toHaveCSS("font-size", "26px");
    await expect(dd).toHaveCSS("font-weight", "600");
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
      await expect(dt).toHaveCSS("font-size", "14px");
      await expect(dt).toHaveCSS("color", colour);
    }
  }
  const hosts = page.locator(".calendar-day .ride-menu-host");
  await expect
    .poll(async () => {
      const a = await hosts.nth(0).boundingBox();
      const b = await hosts.nth(1).boundingBox();
      return a && b ? b.y - (a.y + a.height) : null;
    })
    .toBe(28);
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
    "Ride today",
    "Download .fit",
    "Upload to intervals.icu",
    "Strava upload page",
    "Delete…",
  ]);
});

for (const size of [PHONE, { width: 1280, height: 720 }]) {
  test(`2251-S1 the Ride card menu has no Open at ${size.width} width`, async ({
    page,
  }) => {
    await openCalendar(page, size);
    await page
      .getByRole("button", { name: "Actions for Sweet" })
      .first()
      .click();
    const menu = page.getByRole("menu", { name: "Actions for Sweet" });
    await expect(menu.getByRole("menuitem")).toHaveText([
      "Ride today",
      "Download .fit",
      "Upload to intervals.icu",
      "Strava upload page",
      "Delete…",
    ]);
    await expect(
      menu.getByRole("menuitem", { name: "Ride today" }),
    ).toBeFocused();
    expect(await layoutFaults(page)).toEqual([]);
  });
}

test("2182-S3 the phone Calendar is calm, edge to edge, labels above numbers", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  await expect(page.locator(".screen-header__account")).toHaveCount(0);
  await expect(page.locator(".plan-calendar")).toBeHidden();
  await expect(page.locator(".calendar-week-total")).toHaveCount(0);
  await expect(page.locator(".calendar-week-line").first()).toBeVisible();
  await expect(page.locator(".calendar-week").first()).toHaveCSS(
    "border-top-width",
    "0px",
  );
  const card = page.locator(".calendar-day .calendar-phone-ride").first();
  await expect
    .poll(async () => {
      const box = await card.boundingBox();
      const client = await page.evaluate(
        () => document.documentElement.clientWidth,
      );
      if (!box) return false;
      return (
        box.x >= 0 &&
        box.x <= 1 &&
        box.x + box.width >= client - 1 &&
        box.x + box.width <= client
      );
    })
    .toBe(true);
  const row = card.locator("div").filter({ hasText: "Time" }).first();
  await expect
    .poll(async () => {
      const dt = await row.locator("dt", { hasText: "Time" }).boundingBox();
      const dd = await row.locator("dd").boundingBox();
      return dt && dd ? dt.y + dt.height <= dd.y : false;
    })
    .toBe(true);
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

const box = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error("no box");
  return b;
};

test("2185-S2 on a phone today's Workout is a large card above the Rides", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.setFixedTime(new Date("2026-12-28T10:00:00"));
  await fakeAccount(page, {
    plans: [
      { date: "2026-12-28", name: "Today tempo", text: "-20m 75%", load: 20 },
    ],
  });
  await page.goto("/calendar");
  const card = page.getByRole("region", { name: "Today's workout" });
  await expect(card).toBeVisible();
  const cardBox = await box(card);
  const weeks = page.locator(".calendar-week");
  if ((await weeks.count()) > 0)
    expect(cardBox.y).toBeLessThan((await box(weeks.first())).y);
  const css = (p: string) =>
    card.evaluate((e, k) => getComputedStyle(e).getPropertyValue(k), p);
  expect(await css("border-top-left-radius")).toBe("12px");
  expect(await css("padding-left")).toBe("20px");
  expect(await css("padding-right")).toBe("20px");
  for (const [theme, color] of [
    ["dark", "rgb(34, 42, 68)"],
    ["light", "rgb(227, 233, 255)"],
  ] as const) {
    await page.evaluate(
      (t) => document.documentElement.setAttribute("data-theme", t),
      theme,
    );
    expect(await css("background-color")).toBe(color);
  }
  await expect(card.locator(".today-workout__name")).toHaveCSS(
    "font-size",
    "24px",
  );
  const ride = card.getByRole("button", { name: "Ride Today tempo" });
  const rb = await box(ride);
  expect(Math.abs(rb.width - (cardBox.width - 40))).toBeLessThanOrEqual(1);
  expect(rb.height).toBeGreaterThanOrEqual(44);
  for (const c of [
    card.getByLabel("Move to"),
    card.getByRole("button", { name: "Remove" }),
  ]) {
    await expect(c).toBeVisible();
    expect((await box(c)).height).toBeGreaterThanOrEqual(44);
  }
  await expect(
    page.locator(".calendar-day").filter({ hasText: "Today tempo" }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(await layoutFaults(page)).toEqual([]);
  await ride.click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Today tempo" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start Ride" })).toBeVisible();
});

const closed = async (page: Page, y: number | null) => {
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  if (y !== null)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(y);
  await expect
    .poll(() => page.evaluate(() => history.state?.innerPage))
    .toBeUndefined();
};

test("2190-S3 swipe back, Back and Calendar close a Ride and keep the Calendar's place", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("button", { name: "Actions for Sweet" }),
  ).toHaveCount(2);
  const y = await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    return window.scrollY;
  });
  expect(y).toBeGreaterThan(0);
  const openRide = async () => {
    await page
      .locator(".calendar-day .calendar-phone-ride")
      .last()
      .dispatchEvent("click");
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  };
  await openRide();
  await page.goBack();
  await closed(page, y);
  await openRide();
  await page.getByRole("button", { name: "Back" }).click();
  await closed(page, y);
  await openRide();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await closed(page, y);
  await page.goBack();
  await expect(page).toHaveURL(/\/fitness$/);
  await expect(
    page.getByRole("heading", { name: "Fitness", exact: true }),
  ).toBeVisible();
});

test("2190-S4 on a computer the side menu closes a Ride and goes where it points", async ({
  page,
}) => {
  await openCalendar(page, { width: 1280, height: 720 });
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  const openRide = async () => {
    await page
      .locator(".calendar-day .calendar-desk-ride")
      .filter({ hasText: "Sweet" })
      .first()
      .click();
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  };
  await openRide();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await closed(page, null);
  await openRide();
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  await expect(
    page.getByRole("heading", { name: "Fitness", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/fitness$/);
  await expect
    .poll(() => page.evaluate(() => history.state?.innerPage))
    .toBeUndefined();
  await page.goBack();
  await closed(page, null);
  await page.goBack();
  await expect(page).toHaveURL(/\/fitness$/);
});

test("2209-S1 a week's line of totals has 12px of clear space above its first Ride card", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  const week = page
    .locator(".calendar-week", { has: page.locator(".calendar-phone-ride") })
    .first();
  await expect
    .poll(async () => {
      const card = await week
        .locator(".calendar-phone-ride")
        .first()
        .boundingBox();
      const line = await week.locator(".calendar-week-line").boundingBox();
      return card && line ? card.y - (line.y + line.height) : null;
    })
    .toBe(12);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2212-S1 going back shows the screen and its menu item at once, a tap keeps its fade", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await page.goBack();
  await expect(page).toHaveURL(/\/fitness$/);
  await expect(
    page.getByRole("heading", { name: "Fitness", exact: true }),
  ).toBeVisible();
  const main = page.locator("main#main");
  await expect(main).toHaveAttribute("data-nav", "back");
  await expect(page.locator("main#main > .screen")).toHaveCSS(
    "animation-name",
    "none",
  );
  const fitness = mainMenu(page).getByRole("button", { name: "Fitness" });
  await expect(fitness).toHaveAttribute("aria-current", "page");
  await expect(fitness).toHaveCSS("transition-duration", "0s");
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
  await expect(main).not.toHaveAttribute("data-nav", /.*/);
  await expect(page.locator("main#main > .screen")).toHaveCSS(
    "animation-name",
    "screen-in",
  );
  const calendar = mainMenu(page).getByRole("button", { name: "Calendar" });
  await expect(calendar).toHaveAttribute("aria-current", "page");
  await expect(calendar).toHaveCSS("transition-duration", "0.12s, 0.12s");
});

test("2212-S2 swiping back from a Ride shows the Calendar and its menu item at once", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  await page
    .locator(".calendar-day .calendar-phone-ride")
    .first()
    .dispatchEvent("click");
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  await expect(page.locator("main#main")).toHaveAttribute("data-nav", "back");
  await expect(page.locator("main#main > .screen")).toHaveCSS(
    "animation-name",
    "none",
  );
  const calendar = mainMenu(page).getByRole("button", { name: "Calendar" });
  await expect(calendar).toHaveAttribute("aria-current", "page");
  await expect(calendar).toHaveCSS("transition-duration", "0s");
});

test("2252-S3 the phone Calendar starts with this week's row, today marked, one zone dot", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  const row = page.locator(".calendar-week-row");
  await expect(row).toBeVisible();
  await expect(row.locator(".calendar-week-row-day")).toHaveCount(7);
  const today = page.locator(".calendar-week-row-day--today");
  await expect(today).toHaveCount(1);
  await expect(row.locator(".calendar-week-row-dot")).toHaveCount(1);
  await expect(today.locator(".calendar-week-row-dot")).toHaveCount(1);
  expect(
    await today.locator("circle").evaluate((c) => getComputedStyle(c).fill),
  ).toBe("rgb(61, 134, 133)");
  for (const [theme, bg] of [
    ["dark", "rgb(34, 42, 68)"],
    ["light", "rgb(227, 233, 255)"],
  ] as const) {
    await page.evaluate(
      (t) => document.documentElement.setAttribute("data-theme", t),
      theme,
    );
    expect(
      await today.evaluate((e) => getComputedStyle(e).backgroundColor),
    ).toBe(bg);
  }
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2255-S2 tapping a day in the week row scrolls to it and focuses its actions", async ({
  page,
}) => {
  await openCalendar(page, PHONE, [["row-monday", weekDay(0)]]);
  const row = page.locator(".calendar-week-row");
  const days = page.locator(".calendar-week").first().locator(".calendar-day");
  const monday = row
    .locator(".calendar-week-row-day")
    .first()
    .locator(".calendar-week-row-go");
  await expect(monday).toHaveCount(1);
  await monday.focus();
  await page.keyboard.press("Enter");
  const first = days.last().locator(".ride-menu-button").first();
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport();
  await page
    .locator(".calendar-week-row-day--today .calendar-week-row-go")
    .click();
  const top = days.first().locator(".ride-menu-button").first();
  await expect(top).toBeFocused();
  await expect(top).toBeInViewport();
  expect(await layoutFaults(page)).toEqual([]);
});

test("2263-S1 Previous and Next move the week row and the Calendar follows", async ({
  page,
}) => {
  await openCalendar(page, PHONE, [["row-last-week", weekDay(-7)]]);
  const row = page.locator(".calendar-week-row");
  const weeks = page.locator(".calendar-week");
  const previous = page.getByRole("button", { name: "Previous week" });
  const next = page.getByRole("button", { name: "Next week" });
  await expect(previous).toHaveCount(1);
  await expect(next).toBeDisabled();
  await previous.click();
  await expect(row.locator(".calendar-week-row-day--today")).toHaveCount(0);
  await expect(row.locator(".calendar-week-row-dot")).toHaveCount(1);
  await expect(
    row
      .locator(".calendar-week-row-day")
      .first()
      .locator(".calendar-week-row-dot"),
  ).toHaveCount(1);
  await expect(weeks.nth(1)).toBeInViewport();
  const bar = await box(page.locator(".calendar-week-row-bar"));
  const second = await box(weeks.nth(1));
  expect(second.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  await expect(next).toBeEnabled();
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(row.locator(".calendar-week-row-day--today")).toHaveCount(1);
  await expect(weeks.first()).toBeInViewport();
  expect(await layoutFaults(page)).toEqual([]);
});

test("2263-S2 Previous loads older weeks until the oldest", async ({
  page,
}) => {
  await openCalendar(page, PHONE, [["row-far", weekDay(-140)]], 2);
  const previous = page.getByRole("button", { name: "Previous week" });
  await expect(previous).toHaveCount(1);
  for (let i = 0; i < 20; i++) {
    if (await previous.isDisabled()) break;
    await expect(previous).toBeEnabled();
    await previous.click();
  }
  await expect(previous).toBeDisabled();
  const row = page.locator(".calendar-week-row");
  await expect(row.locator(".calendar-week-row-dot")).toHaveCount(1);
  await expect(
    row
      .locator(".calendar-week-row-day")
      .first()
      .locator(".calendar-week-row-dot"),
  ).toHaveCount(1);
  await expect(page.locator(".calendar-week")).toHaveCount(21);
  await expect(page.locator(".calendar-week").nth(20)).toBeInViewport();
});

test("2263-S3 the week row stays at the top while the Calendar scrolls", async ({
  page,
}) => {
  await openCalendar(page, PHONE, [
    ["s3-a", weekDay(-7)],
    ["s3-b", weekDay(-14)],
  ]);
  const bar = page.locator(".calendar-week-row-bar");
  await expect(bar).toHaveCount(1);
  const y0 = (await box(bar)).y;
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(y0);
  const y = (await box(bar)).y;
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThan(1);
  await expect(bar).toBeInViewport();
  for (const theme of ["dark", "light"]) {
    await page.evaluate(
      (t) => document.documentElement.setAttribute("data-theme", t),
      theme,
    );
    await expect(bar).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("2263-S5 a sideways swipe on the week row moves it a week", async ({
  page,
}) => {
  await openCalendar(page, PHONE, [["row-last-week", weekDay(-7)]]);
  const bar = page.locator(".calendar-week-row-bar");
  const b = await box(bar);
  const y = b.y + b.height / 2;
  const swipe = async (from: number, to: number) => {
    await bar.dispatchEvent("pointerdown", {
      pointerType: "touch",
      isPrimary: true,
      clientX: b.x + from,
      clientY: y,
    });
    await bar.dispatchEvent("pointerup", {
      pointerType: "touch",
      isPrimary: true,
      clientX: b.x + to,
      clientY: y,
    });
  };
  const today = page.locator(".calendar-week-row-day--today");
  await swipe(60, 260);
  await expect(today).toHaveCount(0);
  await expect(
    page
      .locator(".calendar-week-row-day")
      .first()
      .locator(".calendar-week-row-dot"),
  ).toHaveCount(1);
  await swipe(260, 60);
  await expect(today).toHaveCount(1);
  await swipe(60, 90);
  await expect(today).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Next week" })).toBeDisabled();
});
