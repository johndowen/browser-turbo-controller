import { expect, type Page, test } from "@playwright/test";
import { fitFile, START } from "./fitFixture";
import { completeSetup, fakeAccount, layoutFaults } from "./helpers";

const A =
  "2026-12-24-071500-ELEMNT ROAM 9B68-94-0 morning ride with a long name.fit";
const B =
  "20261224071500ELEMNTROAM9B6894000000000000000000000000000000000000000000000000.fit";
const C =
  "20261224071500ELEMNTROAM9B6894000000000000000000000000000000000000000000000000000000.txt.fit";
const file = (name: string, buffer: Buffer) => ({
  name,
  mimeType: "application/octet-stream",
  buffer,
});

const ZONE_KEYS = ["powerZones", "bests", "rideType"];

const routeDebrief = (page: Page) =>
  page.route("**/api/coach-debrief", async (route) => {
    const body = route.request().postDataJSON();
    const facts = body?.facts;
    if (!facts || !ZONE_KEYS.every((k) => k in facts))
      return route.fulfill({ status: 400, json: { error: "facts" } });
    return route.fulfill({
      json: {
        debrief: {
          summary: "Steady.",
          bests: "No new bests.",
          built: "Easy miles.",
          takeaway: "Rest tomorrow.",
        },
      },
    });
  });

const setUp = async (page: Page, freshAnswers = false, rideDebrief = true) => {
  if (freshAnswers)
    await page.addInitScript(() => {
      indexedDB.deleteDatabase("browser-turbo-controller-answers");
    });
  await fakeAccount(page, {
    settings: { thresholdHeartRate: 170, rideDebrief },
    rides: [
      {
        id: "seed",
        startedAt: Date.parse("2026-11-01T06:00:00Z"),
        durationSeconds: 1800,
        load: 40,
        source: "power",
        name: "Seed ride",
        lines: ["{}"],
      },
    ],
  });
  await routeDebrief(page);
  await page.clock.install({ time: new Date("2026-11-01T12:00:00Z") });
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const day = page
    .locator(".calendar-day")
    .filter({ has: page.getByText("Seed ride") });
  const summary = day.locator('summary[aria-label^="Menu for "]');
  const label = (await summary.getAttribute("aria-label"))?.slice(9) ?? "";
  return { day, summary, menu: day.locator("details.day-menu"), label };
};

const importFiles = async (
  s: Awaited<ReturnType<typeof setUp>>,
  files: ReturnType<typeof file>[],
) => {
  await s.summary.click();
  await s.day.locator('input[type="file"][accept=".fit"]').setInputFiles(files);
};

const fits = (s: Awaited<ReturnType<typeof setUp>>) =>
  s.day.getByRole("list", { name: `Import results for ${s.label}` });

const expectFits = async (list: ReturnType<typeof fits>) => {
  for (const li of await list.locator("li").all()) {
    const m = await li.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { l: r.left, r: r.right, sw: el.scrollWidth, cw: el.clientWidth };
    });
    expect(m.l).toBeGreaterThanOrEqual(0);
    expect(m.r).toBeLessThanOrEqual(390);
    expect(m.sw).toBeLessThanOrEqual(m.cw);
  }
};

const doImport = (s: Awaited<ReturnType<typeof setUp>>) =>
  importFiles(s, [
    file(A, fitFile(4301, 60)),
    file(B, fitFile(4302, 120, START + 7200)),
  ]);

test("2113-S1 importing two long-named files closes the menu and lists results in the day", async ({
  page,
}) => {
  const s = await setUp(page);
  await doImport(s);
  const list = fits(s);
  await expect(list.locator("li")).toHaveCount(2);
  await expect(s.menu).not.toHaveAttribute("open", "");
  await expect(list.locator("li").nth(0)).toHaveText(`${A}: Imported`);
  await expect(list.locator("li").nth(1)).toHaveText(`${B}: Imported`);
  expect(await s.menu.locator("ul[aria-label^='Import results']").count()).toBe(
    0,
  );
  const before = await list.evaluate((el, sel) => {
    const card = el.closest(".calendar-day")?.querySelector(sel);
    return card
      ? Boolean(
          el.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
        )
      : false;
  }, ".ride-menu-host");
  expect(before).toBe(true);
  await expectFits(list);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2113-S2 a second import replaces the day's results, skipped and failed", async ({
  page,
}) => {
  const s = await setUp(page);
  await doImport(s);
  await expect(fits(s).locator("li")).toHaveCount(2);
  await importFiles(s, [
    file(A, fitFile(4301, 60)),
    file(C, Buffer.from("not a fit file")),
  ]);
  const items = fits(s).locator("li");
  await expect(items.filter({ hasText: `${C}: Failed.` })).toHaveCount(1);
  await expect(items).toHaveCount(2);
  await expect(s.menu).not.toHaveAttribute("open", "");
  await expect(items.filter({ hasText: `${A}: Skipped.` })).toHaveCount(1);
  await expect(items.filter({ hasText: `${C}: Failed.` })).toHaveAttribute(
    "role",
    "alert",
  );
  await expectFits(fits(s));
  expect(await layoutFaults(page)).toEqual([]);
});

test("2113-S3 clicking the day name or pressing Escape closes the day menu", async ({
  page,
}) => {
  const s = await setUp(page);
  await s.summary.click();
  await expect(s.menu).toHaveAttribute("open", "");
  await s.day.locator(".calendar-day-name").click();
  await expect(s.menu).not.toHaveAttribute("open", "");
  await s.summary.click();
  await expect(s.menu).toHaveAttribute("open", "");
  await page.keyboard.press("Escape");
  await expect(s.menu).not.toHaveAttribute("open", "");
});

test("2115-S1 on a phone the sync results fit inside the week and the menu stays open", async ({
  page,
}) => {
  const s = await setUp(page);
  await s.summary.click();
  await s.day.getByRole("button", { name: "Sync this day" }).click();
  await expect(s.menu).toHaveAttribute("open", "");
  await expect(
    s.menu.getByText(
      "No service is connected, so only your devices were synced.",
    ),
  ).toBeVisible();
  await expect(
    s.menu.getByRole("button", { name: "Open Connections" }),
  ).toBeVisible();
  const week = s.day.locator(
    "xpath=ancestor::*[contains(@class,'calendar-week')][1]",
  );
  const wb = await week.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, r: r.right, t: r.top, b: r.bottom };
  });
  const panel = await s.menu.locator(".day-menu__panel").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, r: r.right, t: r.top, b: r.bottom };
  });
  expect(panel.l).toBeGreaterThanOrEqual(wb.l);
  expect(panel.r).toBeLessThanOrEqual(wb.r);
  expect(panel.t).toBeGreaterThanOrEqual(wb.t);
  expect(panel.b).toBeLessThanOrEqual(wb.b);
  for (const b of await s.menu.locator(".day-menu__panel button").all()) {
    const r = await b.evaluate((el) => {
      const x = el.getBoundingClientRect();
      return { l: x.left, r: x.right, b: x.bottom };
    });
    expect(r.l).toBeGreaterThanOrEqual(wb.l);
    expect(r.r).toBeLessThanOrEqual(wb.r);
    expect(r.b).toBeLessThanOrEqual(wb.b);
  }
  expect(await layoutFaults(page)).toEqual([]);
});

for (const width of [390, 1280]) {
  for (const hasHr of [true, false]) {
    test(`2127-S4 an imported Ride's page shows its zones and bests at ${width} ${hasHr ? "with" : "without"} heart rate`, async ({
      page,
    }) => {
      const fit = hasHr ? fitFile(4401, 1300) : fitFile(4402, 1300, START, 255);
      const s = await setUp(page, true);
      await page.setViewportSize({ width, height: 800 });
      await importFiles(s, [file(A, fit)]);
      await s.day
        .locator(".ride-card-title")
        .filter({ hasNotText: "Seed ride" })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Open", exact: true }).click();
      await expect(
        page.getByRole("table", { name: "Time in power zones" }),
      ).toBeVisible();
      const bests = page.getByRole("table", { name: "Bests on this Ride" });
      await expect(
        bests.getByRole("row", { name: /20 minutes/ }),
      ).toContainText("200\u00a0W");
      const hrTable = page.getByRole("table", {
        name: "Time in heart-rate zones",
      });
      if (hasHr) await expect(hrTable).toBeVisible();
      else {
        await expect(
          page.getByText("No heart rate on this Ride, so no heart-rate zones."),
        ).toBeVisible();
        await expect(hrTable).toHaveCount(0);
      }
      expect(await layoutFaults(page)).toEqual([]);
    });
  }
}

const START_MS = Date.parse("2026-11-01T06:00:00Z");
const calendarRideLines = (start: number, heartRate: number | null) =>
  [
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
    ...Array.from({ length: 30 }, (_, i) => ({
      type: "sample",
      ts: start + (i + 2) * 1000,
      power: 150,
      heartRate,
      cadence: 90,
      target: 100,
      adjustment: 0,
      speed: 7.263,
      distance: 7.26 * (i + 1),
    })),
    { type: "finish", ts: start + 32_000 },
  ].map((line) => JSON.stringify(line));

for (const width of [390, 1280]) {
  test(`2131-S4 an indoor Ride's page shows zones, bests and the Debrief at ${width}`, async ({
    page,
  }) => {
    const store = await fakeAccount(page, {
      settings: { thresholdHeartRate: 170, rideDebrief: true },
    });
    await routeDebrief(page);
    await page.addInitScript(() => {
      indexedDB.deleteDatabase("browser-turbo-controller-answers");
    });
    await page.clock.install({ time: new Date("2026-11-01T12:00:00Z") });
    await page.setViewportSize({ width, height: 800 });
    const rides = [
      { id: "hr", name: "HR ride", heartRate: 140, at: START_MS },
      {
        id: "nohr",
        name: "No HR ride",
        heartRate: null,
        at: START_MS + 3_600_000,
      },
    ];
    for (const r of rides)
      store?.answer({
        method: "PUT",
        url: "http://127.0.0.1/api/records-rides",
        body: JSON.stringify({
          id: r.id,
          startedAt: r.at,
          durationSeconds: 30,
          load: 1,
          source: "recorded",
          name: r.name,
          lines: calendarRideLines(r.at, r.heartRate),
        }),
      });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    for (const r of rides) {
      await page
        .locator(".ride-card-title")
        .filter({ hasText: new RegExp(`^\\s*${r.name}`) })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Open", exact: true }).click();
      await expect(
        page.getByRole("table", { name: "Time in power zones" }),
      ).toBeVisible();
      await expect(
        page.getByRole("table", { name: "Bests on this Ride" }),
      ).toBeVisible();
      await expect(page.getByText("Steady.")).toBeVisible();
      const hrTable = page.getByRole("table", {
        name: "Time in heart-rate zones",
      });
      if (r.heartRate !== null) await expect(hrTable).toBeVisible();
      else
        await expect(
          page.getByText("No heart rate on this Ride, so no heart-rate zones."),
        ).toBeVisible();
      expect(await layoutFaults(page)).toEqual([]);
      await page.getByRole("button", { name: "Back" }).click();
    }
  });
}

test("2131-S5 an imported outdoor Ride's page shows the Debrief", async ({
  page,
}) => {
  const s = await setUp(page, true);
  await importFiles(s, [file(A, fitFile(4501, 1300))]);
  await s.day
    .locator(".ride-card-title")
    .filter({ hasNotText: "Seed ride" })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Open", exact: true }).click();
  await expect(page.getByText("Steady.")).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`2152-S5 a Ride's page shows the Debrief under four headings at ${width}`, async ({
    page,
  }) => {
    const s = await setUp(page, true);
    await page.setViewportSize({ width, height: 800 });
    await importFiles(s, [file(A, fitFile(4501, 1300))]);
    await s.day
      .locator(".ride-card-title")
      .filter({ hasNotText: "Seed ride" })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Open", exact: true }).click();
    await expect(page.getByText("Steady.")).toBeVisible();
    await expect(
      page.locator(".ride-debrief").getByRole("heading", { level: 4 }),
    ).toHaveText(["The Ride", "Your bests", "What it built", "Take away"]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
    ).toBe(false);
  });
}

for (const width of [390, 1280]) {
  test(`2156-S4 with the debrief off a Ride's page offers Turn on AI debrief at ${width}`, async ({
    page,
  }) => {
    const s = await setUp(page, true, false);
    await page.setViewportSize({ width, height: 800 });
    await importFiles(s, [file(A, fitFile(4501, 1300))]);
    await s.day
      .locator(".ride-card-title")
      .filter({ hasNotText: "Seed ride" })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Open", exact: true }).click();
    const button = page.getByRole("button", { name: "Turn on AI debrief" });
    await expect(button).toBeVisible();
    await expect(
      page
        .locator(".ride-debrief")
        .getByText("Ride numbers only: no location, name or email."),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
    ).toBe(false);
    await button.click();
    await expect(page.getByText("Steady.")).toBeVisible();
    await expect(
      page.locator(".ride-debrief").getByRole("heading", { level: 4 }),
    ).toHaveText(["The Ride", "Your bests", "What it built", "Take away"]);
    await page.getByRole("button", { name: "Settings" }).first().click();
    const section = page
      .locator("details")
      .filter({ has: page.getByRole("heading", { name: "AI debrief" }) });
    await section.locator("summary").click();
    await expect(
      section.getByRole("switch", { name: "After-Ride debrief" }),
    ).toBeChecked();
  });
}

test("2154-S3 the Ride's page says writing, failed and then shows the debrief after Try again", async ({
  page,
}) => {
  let answer: "fail" | "ok" = "fail";
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const s = await setUp(page, true);
  await page.route("**/api/coach-debrief", async (route) => {
    await gate;
    if (answer === "fail")
      return route.fulfill({ status: 500, json: { error: "x" } });
    return route.fulfill({
      json: {
        debrief: {
          summary: "Steady.",
          bests: "No new bests.",
          built: "Easy miles.",
          takeaway: "Rest tomorrow.",
        },
      },
    });
  });
  await importFiles(s, [file(A, fitFile(4501, 1300))]);
  await s.day
    .locator(".ride-card-title")
    .filter({ hasNotText: "Seed ride" })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Open", exact: true }).click();
  await expect(page.getByText("Writing your debrief…")).toBeVisible();
  release();
  await expect(
    page.getByText("Your debrief could not be written."),
  ).toBeVisible();
  answer = "ok";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Steady.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Take away" })).toBeVisible();
});
