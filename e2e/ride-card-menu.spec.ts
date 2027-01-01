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
  ).toHaveCount(2 + extra.length);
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
  await page
    .locator(".plan-calendar")
    .getByRole("button", { name: "Cancel" })
    .click();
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
  await card.locator("summary").click();
  for (const c of [
    card.getByRole("button", { name: "Move to another day" }),
    card.getByRole("button", { name: "Remove", exact: true }),
  ]) {
    await expect(c).toBeVisible();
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

test("2271-S4 Ride today on an imported indoor Ride opens the screen before a Ride with a rebuilt Workout", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  const store = await fakeAccount(page);
  const startedAt = new Date().setHours(8, 0, 0, 0);
  const line = JSON.stringify({
    type: "outdoor-ride",
    ts: startedAt,
    ride: {
      identity: "imp_tempo",
      startedAt,
      indoor: true,
      samples: Array.from({ length: 1200 }, (_, ts) => ({
        ts,
        power: ts < 600 ? 150 : 200,
        heartRate: null,
        cadence: null,
        speed: null,
        distance: null,
      })),
      summary: {},
      load: {},
    },
  });
  store.answer({
    method: "PUT",
    url: "http://127.0.0.1/api/records-rides",
    body: JSON.stringify({
      id: "imp_tempo",
      name: "Imported tempo",
      startedAt,
      durationSeconds: 1200,
      load: 30,
      source: "power",
      lines: [line],
    }),
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await page
    .getByRole("button", { name: "Actions for Imported tempo" })
    .click();
  await page
    .getByRole("menu", { name: "Actions for Imported tempo" })
    .getByRole("menuitem", { name: "Ride today" })
    .click();
  await expect(page.locator(".preride-title")).toHaveText("Imported tempo");
  await expect(
    page.getByText("Rebuilt from the power recorded on this Ride."),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Steps" }).getByRole("listitem"),
  ).toHaveText(["10m at 75% of FTP", "10m at 100% of FTP"]);
  await expect(page.getByRole("button", { name: "Start Ride" })).toHaveCount(1);
  expect(await layoutFaults(page)).toEqual([]);
});

for (const [label, size] of [
  ["phone", PHONE],
  ["desktop", { width: 1280, height: 720 }],
] as const) {
  test(`2273-S3 Ride today on a long outdoor Ride opens a long Workout that scrolls (${label})`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const store = await fakeAccount(page);
    const startedAt = new Date().setHours(8, 0, 0, 0);
    const levels = [150, 300, 180, 350, 200, 400];
    let moving = 0;
    const samples = Array.from({ length: 7500 }, (_, ts) => {
      if (ts >= 3600 && ts < 3900) return { ts, power: 0, speed: 0 };
      const m = moving++;
      return m >= 7140
        ? { ts, power: 0, speed: 10 }
        : { ts, power: levels[Math.floor(m / 30) % 6], speed: 8 };
    }).map((s) => ({
      ...s,
      heartRate: null,
      cadence: null,
      distance: null,
    }));
    const line = JSON.stringify({
      type: "outdoor-ride",
      ts: startedAt,
      ride: {
        identity: "out_long",
        startedAt,
        samples,
        summary: {},
        load: {},
      },
    });
    store.answer({
      method: "PUT",
      url: "http://127.0.0.1/api/records-rides",
      body: JSON.stringify({
        id: "out_long",
        name: "Long hills",
        startedAt,
        durationSeconds: 7200,
        load: 150,
        summary: {
          name: "Long hills",
          startedAt,
          durationSeconds: 7200,
          load: 150,
          outdoor: true,
        },
        lines: [line],
      }),
    });
    await completeSetup(page);
    await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
    await page.getByRole("button", { name: "Actions for Long hills" }).click();
    await page
      .getByRole("menu", { name: "Actions for Long hills" })
      .getByRole("menuitem", { name: "Ride today" })
      .click();
    await expect(page.locator(".preride-title")).toHaveText("Long hills");
    const steps = page.getByRole("list", { name: "Steps" });
    const items = steps.getByRole("listitem");
    await expect(items).toHaveCount(239);
    await expect(items.first()).toHaveText("30s at 75% of FTP");
    await expect(items.nth(237)).toHaveText("30s at 175% of FTP");
    await expect(items.last()).toHaveText("1m at 40% of FTP");
    await expect(steps).toHaveCSS("overflow-y", "auto");
    const box = await steps.boundingBox();
    expect(box?.height ?? Infinity).toBeLessThanOrEqual(size.height / 2);
    expect(await steps.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await expect(page.getByRole("button", { name: "Start Ride" })).toHaveCount(
      1,
    );
    expect(await layoutFaults(page)).toEqual([]);
  });
}

for (const [label, size] of [
  ["phone", PHONE],
  ["desktop", { width: 1280, height: 720 }],
] as const) {
  test(`2287-S3 the Rider picks the smoothing before an outdoor Ride and the steps redraw (${label})`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    let fetched = 0;
    page.on("request", (r) => {
      if (r.url().includes("stored=hill_reps")) fetched++;
    });
    const store = await fakeAccount(page);
    const startedAt = new Date().setHours(8, 0, 0, 0);
    const samples = Array.from({ length: 600 }, (_, k) => ({
      ts: k,
      power: k % 60 < 12 ? 400 : 200,
      speed: 8,
      heartRate: null,
      cadence: null,
      distance: null,
    }));
    const line = JSON.stringify({
      type: "outdoor-ride",
      ts: startedAt,
      ride: {
        identity: "hill_reps",
        startedAt,
        samples,
        summary: {},
        load: {},
      },
    });
    store.answer({
      method: "PUT",
      url: "http://127.0.0.1/api/records-rides",
      body: JSON.stringify({
        id: "hill_reps",
        name: "Hill repeats",
        startedAt,
        durationSeconds: 600,
        load: 15,
        summary: {
          name: "Hill repeats",
          startedAt,
          durationSeconds: 600,
          load: 15,
          outdoor: true,
        },
        lines: [line],
      }),
    });
    await completeSetup(page);
    await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
    await page
      .getByRole("button", { name: "Actions for Hill repeats" })
      .click();
    await page
      .getByRole("menu", { name: "Actions for Hill repeats" })
      .getByRole("menuitem", { name: "Ride today" })
      .click();
    const group = page.getByRole("group", { name: "Smoothing" });
    const items = page
      .getByRole("list", { name: "Steps" })
      .getByRole("listitem");
    await expect(group.getByRole("radio")).toHaveCount(5);
    await expect(group.getByRole("radio", { name: "3 s" })).toBeChecked();
    await expect(items).toHaveCount(20);
    await expect(items.nth(0)).toHaveText("12s at 200% of FTP");
    await expect(items.nth(1)).toHaveText("48s at 100% of FTP");
    await group.getByRole("radio", { name: "30 s" }).check();
    await expect(group.getByRole("radio", { name: "30 s" })).toBeChecked();
    await expect(group.getByRole("radio", { name: "3 s" })).not.toBeChecked();
    await expect(items).toHaveCount(20);
    await expect(items.nth(0)).toHaveText("30s at 140% of FTP");
    await expect(items.nth(1)).toHaveText("30s at 100% of FTP");
    expect(fetched).toBe(1);
    if (size === PHONE) {
      for (const box of await page
        .locator(".preride-smoothing label")
        .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)))
        expect(box).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole("button", { name: "Start Ride" })).toHaveCount(
      1,
    );
    expect(await layoutFaults(page)).toEqual([]);
  });
}

for (const [label, size] of [
  ["phone", PHONE],
  ["desktop", { width: 1280, height: 720 }],
] as const) {
  test(`2290-S1 every step number in the Steps list shows in full (${label})`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const store = await fakeAccount(page);
    const startedAt = new Date().setHours(8, 0, 0, 0);
    const levels = [150, 300, 180, 350, 200, 400];
    let moving = 0;
    const samples = Array.from({ length: 7500 }, (_, ts) => {
      if (ts >= 3600 && ts < 3900) return { ts, power: 0, speed: 0 };
      const m = moving++;
      return m >= 7140
        ? { ts, power: 0, speed: 10 }
        : { ts, power: levels[Math.floor(m / 30) % 6], speed: 8 };
    }).map((s) => ({
      ...s,
      heartRate: null,
      cadence: null,
      distance: null,
    }));
    const line = JSON.stringify({
      type: "outdoor-ride",
      ts: startedAt,
      ride: {
        identity: "out_long",
        startedAt,
        samples,
        summary: {},
        load: {},
      },
    });
    store.answer({
      method: "PUT",
      url: "http://127.0.0.1/api/records-rides",
      body: JSON.stringify({
        id: "out_long",
        name: "Long hills",
        startedAt,
        durationSeconds: 7200,
        load: 150,
        summary: {
          name: "Long hills",
          startedAt,
          durationSeconds: 7200,
          load: 150,
          outdoor: true,
        },
        lines: [line],
      }),
    });
    await completeSetup(page);
    await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
    await page.getByRole("button", { name: "Actions for Long hills" }).click();
    await page
      .getByRole("menu", { name: "Actions for Long hills" })
      .getByRole("menuitem", { name: "Ride today" })
      .click();
    await expect(page.locator(".preride-title")).toHaveText("Long hills");
    const steps = page.getByRole("list", { name: "Steps" });
    const items = steps.getByRole("listitem");
    await expect(steps).toHaveCSS("list-style-position", "inside");
    await expect(items).toHaveCount(239);
    await items.nth(109).scrollIntoViewIfNeeded();
    await expect(items.nth(109)).toBeVisible();
    expect(await steps.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    expect(await layoutFaults(page)).toEqual([]);
  });
}
