import { expect, type Locator, type Page, test } from "@playwright/test";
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
        startedAt: Date.parse("2026-10-29T06:00:00Z"),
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
  const handle = async (d: number) => {
    const label = await page.evaluate(
      (dd) =>
        new Date(2026, 10, dd).toLocaleDateString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
        }),
      d,
    );
    const summary = page.locator(`summary[aria-label="Menu for ${label}"]`);
    const day = page.locator(".calendar-day").filter({
      has: page.locator(".calendar-day-name, .ride-card-when").getByText(label),
    });
    return { day, summary, menu: day.locator("details.day-menu"), label };
  };
  return handle(1);
};

const importFiles = async (
  s: Awaited<ReturnType<typeof setUp>>,
  files: ReturnType<typeof file>[],
  t: { day: Locator; summary: Locator } = s,
) => {
  await t.summary.click();
  await t.day.locator('input[type="file"][accept=".fit"]').setInputFiles(files);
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
  await expect(s.day.locator("details.day-menu[open]")).toHaveCount(0);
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
  await page.locator("header.screen-header").getByLabel("More actions").click();
  await page
    .locator('.calendar-menu__panel input[type="file"][accept=".fit"]')
    .setInputFiles([
      file(A, fitFile(4301, 60)),
      file(C, Buffer.from("not a fit file")),
    ]);
  const items = page
    .getByRole("list", { name: "Import results for FIT files" })
    .locator("li");
  await expect(items.filter({ hasText: `${C}: Failed.` })).toHaveCount(1);
  await expect(items).toHaveCount(2);
  await expect(items.filter({ hasText: `${A}: Skipped.` })).toHaveCount(1);
  await expect(items.filter({ hasText: `${C}: Failed.` })).toHaveAttribute(
    "role",
    "alert",
  );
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
      await expect(
        page.getByRole("list", { name: "Time in power zones" }),
      ).toBeVisible();
      const bests = page.getByRole("list", { name: "Your bests" });
      await expect(
        bests.getByRole("listitem").filter({ hasText: "20 min" }),
      ).toContainText("200\u00a0W");
      const hrTable = page.getByRole("list", {
        name: "Time in heart-rate zones",
      });
      if (hasHr) await expect(hrTable).toBeVisible();
      else {
        await expect(
          page.getByText("No heart rate on this Ride, so no heart-rate zones."),
        ).toHaveCount(0);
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
      await expect(
        page.getByRole("list", { name: "Time in power zones" }),
      ).toBeVisible();
      await expect(
        page.getByRole("list", { name: "Your bests" }),
      ).toBeVisible();
      await expect(page.locator(".ride-page-summary")).toBeVisible();
      const hrTable = page.getByRole("list", {
        name: "Time in heart-rate zones",
      });
      if (r.heartRate !== null) await expect(hrTable).toBeVisible();
      else
        await expect(
          page.getByText("No heart rate on this Ride, so no heart-rate zones."),
        ).toHaveCount(0);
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
  await expect(page.locator(".ride-page-summary")).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`2175-S6 a Ride's page shows the written debrief under four headings with no AI call at ${width}`, async ({
    page,
  }) => {
    let calls = 0;
    page.on("request", (r) => {
      if (r.url().includes("/api/coach-debrief")) calls += 1;
    });
    const s = await setUp(page, true, false);
    await page.setViewportSize({ width, height: 800 });
    await importFiles(s, [file(A, fitFile(4501, 1300))]);
    await s.day
      .locator(".ride-card-title")
      .filter({ hasNotText: "Seed ride" })
      .first()
      .click();
    await expect(page.locator(".ride-page-summary")).toBeVisible();
    await expect(
      page.locator(".ride-debrief").getByRole("heading", { level: 3 }),
    ).toHaveText(["What it built"]);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      ),
    ).toBe(false);
    expect(calls).toBe(0);
  });
}

const outdoorLines = (
  at: number,
  o: {
    power: number | null;
    heartRate: number | null;
    positioned: boolean;
    finish?: number;
    speed?: number;
  },
): string[] => {
  const samples = Array.from({ length: 60 }, (_, i) => ({
    ts: at + i * 1000,
    power: o.finish !== undefined && i >= 50 ? o.finish : o.power,
    heartRate: o.heartRate,
    cadence: null,
    speed: o.speed ?? null,
    distance: null,
    ...(o.positioned ? { lat: 51.5 + i * 0.0005, lng: -0.1 - i * 0.0005 } : {}),
  }));
  const method =
    o.power !== null ? "power" : o.heartRate !== null ? "heart rate" : "none";
  return [
    JSON.stringify({
      type: "outdoor-ride",
      ride: {
        identity: `${at}:map`,
        startedAt: at,
        samples,
        summary: {
          durationSeconds: 60,
          elapsedSeconds: 60,
          averagePower: o.power,
          maxPower: o.power,
          averageHeartRate: o.heartRate,
          maxHeartRate: o.heartRate,
          distance: null,
          averageSpeed: null,
          maxSpeed: null,
          averageCadence: null,
        },
        load: {
          load: 1,
          method,
          ftp: 200,
          thresholdHeartRate: 170,
        },
      },
    }),
  ];
};

const mapSetUp = async (
  page: Page,
  rides: {
    id: string;
    name: string;
    at: number;
    lines: string[];
    summary?: object;
  }[],
) => {
  const store = await fakeAccount(page, {
    settings: { thresholdHeartRate: 170 },
  });
  await page.emulateMedia({ colorScheme: "dark" });
  const tiles: string[] = [];
  const code: string[] = [];
  const workers: number[] = [];
  await page.route("https://tiles.openfreemap.org/**", async (route) => {
    tiles.push(route.request().url());
    await route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify({
        version: 8,
        sources: {},
        layers: [
          {
            id: "bg",
            type: "background",
            paint: { "background-color": "#222222" },
          },
        ],
      }),
    });
  });
  page.on("request", (r) => {
    if (/\/assets\/(routeMap|maplibre)[^/]*\.js$/.test(r.url()))
      code.push(r.url());
  });
  page.on("response", (r) => {
    if (/maplibre-gl-worker[^/]*\.mjs/.test(r.url())) workers.push(r.status());
  });
  await page.addInitScript(() => {
    indexedDB.deleteDatabase("browser-turbo-controller-answers");
  });
  await page.clock.install({ time: new Date("2026-11-01T12:00:00Z") });
  for (const r of rides)
    store?.answer({
      method: "PUT",
      url: "http://127.0.0.1/api/records-rides",
      body: JSON.stringify({
        id: r.id,
        startedAt: r.at,
        durationSeconds: 60,
        load: 1,
        source: "fit",
        name: r.name,
        lines: r.lines,
        ...(r.summary ? { summary: r.summary } : {}),
      }),
    });
  return { tiles, code, workers };
};

const openRideByName = async (page: Page, name: string) => {
  await page
    .locator(".ride-card-title")
    .filter({ hasText: new RegExp(`^\\s*${name}`) })
    .first()
    .click();
};

for (const width of [390, 1280]) {
  test(`2200-S2 an outdoor Ride with a route shows a map coloured by power zones at ${width}`, async ({
    page,
  }) => {
    const seen = await mapSetUp(page, [
      {
        id: "route",
        name: "Map ride",
        at: START_MS,
        lines: outdoorLines(START_MS, {
          power: 200,
          heartRate: 150,
          positioned: true,
        }),
      },
    ]);
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    const before = seen.code.length;
    expect(before).toBe(0);
    await openRideByName(page, "Map ride");
    const map = page.getByRole("region", { name: "Route map" });
    await expect(map).toBeVisible();
    const box = await map.boundingBox();
    const pills = await page
      .locator(".ride-page-summary")
      .first()
      .boundingBox();
    const chart = await page.locator(".history-chart").boundingBox();
    expect(box && pills && chart).toBeTruthy();
    if (box && pills && chart) {
      expect(box.y + box.height).toBeLessThanOrEqual(pills.y);
      expect(box.y + box.height).toBeLessThanOrEqual(chart.y);
    }
    await expect(
      page
        .getByRole("list", { name: "Time in power zones" })
        .getByRole("listitem"),
    ).toHaveText([
      "Z1 Active recovery 0s 0%",
      "Z2 Endurance 0s 0%",
      "Z3 Tempo 0s 0%",
      "Z4 Threshold 1m 100%",
      "Z5 VO2max 0s 0%",
      "Z6 Anaerobic 0s 0%",
      "Z7 Neuromuscular 0s 0%",
    ]);
    await expect(
      map.getByText("OpenFreeMap © OpenMapTiles Data from OpenStreetMap"),
    ).toBeVisible();
    await expect.poll(() => seen.code.length).toBeGreaterThan(0);
    await expect.poll(() => seen.workers).toContain(200);
    await expect
      .poll(() => seen.tiles)
      .toEqual(["https://tiles.openfreemap.org/styles/dark"]);
    expect(await layoutFaults(page)).toEqual([]);
    if (width === 390) {
      for (const n of ["Zoom in", "Zoom out"]) {
        await expect(page.getByRole("button", { name: n })).toBeHidden();
      }
      const canvas = await map.locator("canvas").boundingBox();
      const top = (await map.boundingBox())?.y ?? 0;
      if (canvas)
        await page.mouse.move(
          canvas.x + canvas.width / 2,
          canvas.y + canvas.height / 2,
        );
      await page.mouse.wheel(0, 300);
      await expect
        .poll(async () => (await map.boundingBox())?.y ?? top)
        .toBeLessThan(top);
    } else {
      await page.emulateMedia({ colorScheme: "light" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
      await expect
        .poll(() => seen.tiles)
        .toContain("https://tiles.openfreemap.org/styles/positron");
      for (const u of seen.tiles)
        expect([
          "https://tiles.openfreemap.org/styles/dark",
          "https://tiles.openfreemap.org/styles/positron",
        ]).toContain(u);
    }
  });
}

test("2200-S3 a Ride with heart rate only, none, or no route", async ({
  page,
}) => {
  const seen = await mapSetUp(page, [
    {
      id: "noroute",
      name: "No route ride",
      at: START_MS,
      lines: outdoorLines(START_MS, {
        power: 200,
        heartRate: 150,
        positioned: false,
      }),
    },
    {
      id: "hrroute",
      name: "HR map ride",
      at: START_MS + 3_600_000,
      lines: outdoorLines(START_MS + 3_600_000, {
        power: null,
        heartRate: 150,
        positioned: true,
      }),
    },
    {
      id: "plainroute",
      name: "Plain map ride",
      at: START_MS + 7_200_000,
      lines: outdoorLines(START_MS + 7_200_000, {
        power: null,
        heartRate: null,
        positioned: true,
      }),
    },
  ]);
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const map = page.getByRole("region", { name: "Route map" });
  await openRideByName(page, "HR map ride");
  await expect(map).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Time in heart-rate zones" })
      .getByRole("listitem"),
  ).toHaveText([
    "Z1 Active recovery 0s 0%",
    "Z2 Endurance 1m 100%",
    "Z3 Tempo 0s 0%",
    "Z4 Threshold 0s 0%",
    "Z5 VO2max 0s 0%",
  ]);
  await expect(
    page.getByRole("list", { name: "Time in power zones" }),
  ).toHaveCount(0);
  expect(await layoutFaults(page)).toEqual([]);
  await page.getByRole("button", { name: "Back" }).click();
  await openRideByName(page, "Plain map ride");
  await expect(map).toBeVisible();
  await expect(map.getByRole("list")).toHaveCount(0);
  expect(await layoutFaults(page)).toEqual([]);
  await page.getByRole("button", { name: "Back" }).click();
  const answer = page.waitForResponse((r) =>
    r.url().includes("/api/records-rides?stored=noroute"),
  );
  const tilesBefore = seen.tiles.length;
  await openRideByName(page, "No route ride");
  await answer;
  await expect.poll(() => page.locator(".ride-map--waiting").count()).toBe(0);
  await expect(map).toHaveCount(0);
  expect(seen.tiles.length).toBe(tilesBefore);
  expect(await layoutFaults(page)).toEqual([]);
});

const burstRide = [
  {
    id: "burst",
    name: "Burst ride",
    at: START_MS,
    lines: outdoorLines(START_MS, {
      power: 100,
      heartRate: 150,
      positioned: true,
      finish: 400,
    }),
  },
];
const PLAIN_TEXT =
  "The street map could not load, so the route is shown without streets.";
const strokes = (page: Page) =>
  page
    .getByRole("region", { name: "Route map" })
    .locator("svg.ride-map-plain polyline")
    .evaluateAll((els) => els.map((e) => e.getAttribute("stroke")));

test("2440-S4 a Threshold ride keeps its yellow edge only in light mode", async ({
  page,
}) => {
  await mapSetUp(page, [
    {
      id: "threshold",
      name: "Threshold ride",
      at: START_MS,
      lines: outdoorLines(START_MS, {
        power: 200,
        heartRate: 150,
        positioned: true,
        finish: 100,
      }),
    },
  ]);
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await openRideByName(page, "Threshold ride");
  const path = page.locator("svg.ride-map-plain path");
  const bar = page
    .getByRole("list", { name: "Time in power zones" })
    .locator(".ride-zones-fill")
    .nth(3);
  await expect
    .poll(() => chartCount(page, "#ffd93b"))
    .toBeGreaterThanOrEqual(100);
  expect(await chartCount(page, "#a17a00")).toBe(0);
  await expect(path).toHaveCount(1);
  await expect(path).toHaveCSS("stroke", "rgba(0, 0, 0, 0)");
  await expect(bar).toHaveCSS(
    "box-shadow",
    "rgba(0, 0, 0, 0) 0px 0px 0px 1px inset",
  );
  await page.evaluate(() =>
    document.documentElement.setAttribute("data-theme", "light"),
  );
  await expect
    .poll(() => chartCount(page, "#ecb400"))
    .toBeGreaterThanOrEqual(100);
  await expect
    .poll(() => chartCount(page, "#a17a00"))
    .toBeGreaterThanOrEqual(100);
  await expect(path).toHaveCSS("stroke", "rgb(161, 122, 0)");
  await expect(bar).toHaveCSS(
    "box-shadow",
    "rgb(161, 122, 0) 0px 0px 0px 1px inset",
  );
  expect(await layoutFaults(page)).toEqual([]);
});

for (const width of [390, 1280]) {
  test(`2202-S2 the average switch recolours the route on the same map at ${width}`, async ({
    page,
  }) => {
    const seen = await mapSetUp(page, burstRide);
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const map = page.getByRole("region", { name: "Route map" });
    const group = map.getByRole("group", { name: "Average over" });
    const three = group.getByRole("button", { name: "3 s", exact: true });
    const thirty = group.getByRole("button", { name: "30 s", exact: true });
    await expect(three).toHaveAttribute("aria-pressed", "true");
    await expect(thirty).toHaveAttribute("aria-pressed", "false");
    const g = await group.boundingBox();
    const box = await map.locator(".ride-map-box").boundingBox();
    expect(g && box).toBeTruthy();
    if (g && box) {
      expect(g.y).toBeGreaterThanOrEqual(box.y);
      expect(g.y + g.height).toBeLessThanOrEqual(box.y + box.height);
      expect(g.x + g.width).toBeLessThanOrEqual(width);
    }
    for (const b of [three, thirty]) {
      const r = await b.boundingBox();
      expect(r?.width).toBeGreaterThanOrEqual(44);
      expect(r?.height).toBeGreaterThanOrEqual(44);
    }
    await expect.poll(() => map.locator("canvas").count()).toBe(1);
    await expect
      .poll(() => seen.tiles)
      .toEqual(["https://tiles.openfreemap.org/styles/dark"]);
    const canvas = await map.locator("canvas").elementHandle();
    await thirty.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => thirty.getAttribute("aria-pressed")).toBe("true");
    await expect.poll(() => three.getAttribute("aria-pressed")).toBe("false");
    expect(await canvas?.evaluate((c) => c.isConnected)).toBe(true);
    expect(seen.tiles).toEqual(["https://tiles.openfreemap.org/styles/dark"]);
    await three.click();
    await expect.poll(() => three.getAttribute("aria-pressed")).toBe("true");
    expect(await layoutFaults(page)).toEqual([]);
  });

  test(`2202-S3 the route shows without streets when the map cannot load at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, burstRide);
    await page.route("https://tiles.openfreemap.org/**", (route) =>
      route.abort(),
    );
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const map = page.getByRole("region", { name: "Route map" });
    await expect(map.getByRole("status")).toHaveText(PLAIN_TEXT);
    await expect
      .poll(() => strokes(page))
      .toEqual([
        "var(--color-zone-1)",
        "var(--color-zone-4)",
        "var(--color-zone-6)",
        "var(--color-zone-7)",
      ]);
    await expect(map.locator(".maplibregl-canvas")).toHaveCount(0);
    await expect(
      map.getByText("OpenFreeMap © OpenMapTiles Data from OpenStreetMap"),
    ).toHaveCount(0);
    await expect(
      page
        .getByRole("list", { name: "Time in power zones" })
        .getByRole("listitem"),
    ).toHaveCount(7);
    const svg = await map.locator("svg.ride-map-plain").boundingBox();
    expect(svg?.height).toBeGreaterThanOrEqual(300);
    expect((svg?.x ?? 0) + (svg?.width ?? 0)).toBeLessThanOrEqual(width);
    await map.getByRole("button", { name: "30 s", exact: true }).click();
    await expect
      .poll(() => strokes(page))
      .toEqual([
        "var(--color-zone-1)",
        "var(--color-zone-2)",
        "var(--color-zone-3)",
        "var(--color-zone-4)",
      ]);
    expect(await layoutFaults(page)).toEqual([]);
  });
}

test("2202-S3 the route shows without streets when the map code is not on the device", async ({
  page,
}) => {
  const seen = await mapSetUp(page, burstRide);
  await page.route(/\/assets\/(routeMap|maplibre)[^/]*\.js$/, (route) =>
    route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await openRideByName(page, "Burst ride");
  const map = page.getByRole("region", { name: "Route map" });
  await expect(map.getByRole("status")).toHaveText(PLAIN_TEXT);
  await expect
    .poll(() => strokes(page))
    .toEqual([
      "var(--color-zone-1)",
      "var(--color-zone-4)",
      "var(--color-zone-6)",
      "var(--color-zone-7)",
    ]);
  expect(seen.tiles).toEqual([]);
});

const oneRide = [
  {
    id: "burst",
    name: "Burst ride",
    at: START_MS,
    lines: outdoorLines(START_MS, {
      power: 100,
      heartRate: 150,
      positioned: true,
      finish: 400,
      speed: 7.5,
    }),
  },
];
const chartCount = (page: Page, hex: string) =>
  page.evaluate((h) => {
    const c = document.querySelector(".history-chart canvas");
    if (!(c instanceof HTMLCanvasElement)) return -1;
    const ctx = c.getContext("2d");
    if (!ctx) return -1;
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const want = [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (
        d[i + 3] === 255 &&
        Math.abs((d[i] ?? 0) - (want[0] ?? 0)) <= 2 &&
        Math.abs((d[i + 1] ?? 0) - (want[1] ?? 0)) <= 2 &&
        Math.abs((d[i + 2] ?? 0) - (want[2] ?? 0)) <= 2
      )
        n++;
    return n;
  }, hex);

const zoneCounts = async (page: Page, old: string, z1: string, z7: string) => ({
  z1: (await chartCount(page, z1)) >= 20,
  z7: (await chartCount(page, z7)) >= 20,
  old: await chartCount(page, old),
});

test("2227-S1 the power line is drawn in zone colours in both themes at 390", async ({
  page,
}) => {
  await mapSetUp(page, oneRide);
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await openRideByName(page, "Burst ride");
  await expect(page.locator(".history-chart canvas")).toBeVisible();
  await expect
    .poll(() => zoneCounts(page, "#7c9cff", "#9aa3b2", "#c77dff"))
    .toEqual({ z1: true, z7: true, old: 0 });
  await expect(page.locator(".history-chart .u-legend")).toContainText(
    "Heart rate",
  );
  await page.evaluate(() =>
    document.documentElement.setAttribute("data-theme", "light"),
  );
  await expect
    .poll(() => zoneCounts(page, "#2849c9", "#768194", "#8a3fd1"))
    .toEqual({ z1: true, z7: true, old: 0 });
  expect(await layoutFaults(page)).toEqual([]);
});

const READ = (t: string, w: number, z: string) =>
  `Time ${t}, power ${w} W in ${z}, heart rate 150 bpm, speed 27 km/h`;

for (const width of [390, 1280]) {
  test(`2227-S2 sliding the chart or its keys moves the point on the plain route at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, oneRide);
    await page.route("https://tiles.openfreemap.org/**", (route) =>
      route.abort(),
    );
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const map = page.getByRole("region", { name: "Route map" });
    await expect(map.getByRole("status")).toHaveText(PLAIN_TEXT);
    const slider = page.getByRole("slider", {
      name: "Point in the Ride",
      exact: true,
    });
    await expect(slider).toBeVisible();
    const rounded = async (l: Locator) => {
      const b = await l.boundingBox();
      return {
        x: Math.round(b?.x ?? -1),
        y: Math.round(b?.y ?? -1),
        width: Math.round(b?.width ?? -1),
        height: Math.round(b?.height ?? -1),
      };
    };
    expect(await rounded(slider)).toEqual(
      await rounded(page.locator(".history-chart .u-over")),
    );
    await expect(map.getByRole("slider")).toHaveCount(0);
    await expect(map.locator(".ride-map-point")).toHaveCount(0);
    const point = page.locator(".ride-chart-point");
    await expect(point).toHaveText(
      "Slide along the chart, or use the arrow keys, to see the numbers at any point.",
    );
    const circle = () =>
      map.locator("circle.ride-map-plain-marker").evaluate((c) => ({
        cx: Math.round(Number(c.getAttribute("cx"))),
        cy: Math.round(Number(c.getAttribute("cy"))),
      }));
    const pair = (which: "first" | "last") =>
      map.locator("polyline").evaluateAll((ls, w) => {
        const l = w === "first" ? ls[0] : ls[ls.length - 1];
        const ps = (l?.getAttribute("points") ?? "").trim().split(" ");
        const xy =
          (w === "first" ? ps[0] : ps[ps.length - 1])?.split(",") ?? [];
        return { cx: Math.round(Number(xy[0])), cy: Math.round(Number(xy[1])) };
      }, which);
    await slider.focus();
    await page.keyboard.press("End");
    await expect.poll(() => point.textContent()).toBe(READ("0:59", 400, "Z7"));
    expect(await slider.getAttribute("aria-valuetext")).toBe(
      READ("0:59", 400, "Z7"),
    );
    await expect(map.locator("circle.ride-map-plain-marker")).toHaveCount(1);
    expect(await circle()).toEqual(await pair("last"));
    await page.keyboard.press("Home");
    await expect.poll(() => point.textContent()).toBe(READ("0:00", 100, "Z1"));
    expect(await circle()).toEqual(await pair("first"));
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => point.textContent()).toBe(READ("0:01", 100, "Z1"));
    await page.evaluate(() => window.scrollTo(0, 0));
    const target = await map.locator("svg.ride-map-plain").evaluate((svg) => {
      if (!(svg instanceof SVGSVGElement)) return null;
      const ps = (svg.querySelector("polyline")?.getAttribute("points") ?? "")
        .trim()
        .split(" ");
      const xy = (ps[30] ?? "").split(",").map(Number);
      const m = svg.getScreenCTM();
      if (!m) return null;
      const s = new DOMPoint(xy[0], xy[1]).matrixTransform(m);
      return { x: s.x, y: s.y };
    });
    if (!target) throw new Error("no drawing");
    await page.mouse.click(target.x, target.y);
    await expect.poll(() => point.textContent()).toBe(READ("0:30", 100, "Z1"));
    await expect(slider).toHaveValue("30");
    const box = await slider.boundingBox();
    await slider.click({
      position: {
        x: Math.round(box?.width ?? 0) - 1,
        y: Math.round((box?.height ?? 0) / 2),
      },
    });
    await expect.poll(() => point.textContent()).toBe(READ("0:59", 400, "Z7"));
    expect(await circle()).toEqual(await pair("last"));
    expect(await layoutFaults(page)).toEqual([]);
  });
}

test("2227-S3 a tap on the street map moves the point and the slider moves the marker at 390", async ({
  page,
}) => {
  const seen = await mapSetUp(page, oneRide);
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await openRideByName(page, "Burst ride");
  const map = page.getByRole("region", { name: "Route map" });
  const slider = page.getByRole("slider", {
    name: "Point in the Ride",
    exact: true,
  });
  await expect(slider).toBeVisible();
  await expect.poll(() => map.locator("canvas").count()).toBe(1);
  await expect
    .poll(() => seen.tiles)
    .toEqual(["https://tiles.openfreemap.org/styles/dark"]);
  await map.locator("canvas").click();
  const point = page.locator(".ride-chart-point");
  await expect
    .poll(() => point.textContent())
    .toMatch(
      /^Time 0:(29|30), power 100 W in Z1, heart rate 150 bpm, speed 27 km\/h$/,
    );
  await expect(map.locator(".ride-map-marker")).toHaveCount(1);
  await slider.focus();
  await page.keyboard.press("End");
  await expect.poll(() => point.textContent()).toBe(READ("0:59", 400, "Z7"));
  await expect(map.locator(".ride-map-marker")).toHaveCount(1);
  expect(seen.tiles).toEqual(["https://tiles.openfreemap.org/styles/dark"]);
  expect(await layoutFaults(page)).toEqual([]);
});

const CREDIT = "OpenFreeMap © OpenMapTiles Data from OpenStreetMap";

const openBurst = async (page: Page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await openRideByName(page, "Burst ride");
  return page.getByRole("region", { name: "Route map" });
};

test("2208-S1 a failed tile or picture keeps the streets at 390", async ({
  page,
}) => {
  await mapSetUp(page, burstRide);
  const broken: string[] = [];
  await page.route("https://tiles.openfreemap.org/styles/dark", (route) =>
    route.fulfill({
      status: 200,
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/json",
      body: JSON.stringify({
        version: 8,
        sprite: "https://tiles.openfreemap.org/broken/sprite",
        sources: {
          streets: {
            type: "raster",
            tiles: ["https://tiles.openfreemap.org/broken/{z}/{x}/{y}.png"],
            tileSize: 256,
          },
        },
        layers: [
          {
            id: "bg",
            type: "background",
            paint: { "background-color": "#222222" },
          },
          { id: "streets", type: "raster", source: "streets" },
        ],
      }),
    }),
  );
  await page.route("https://tiles.openfreemap.org/broken/**", (route) => {
    broken.push(route.request().url());
    return route.abort();
  });
  const map = await openBurst(page);
  await expect
    .poll(() => broken.some((u) => u.includes("/broken/sprite")))
    .toBe(true);
  const thirty = map.getByRole("button", { name: "30 s", exact: true });
  await thirty.click();
  await expect.poll(() => thirty.getAttribute("aria-pressed")).toBe("true");
  await expect(map.locator(".maplibregl-canvas")).toHaveCount(1);
  await expect(map.getByRole("status")).toHaveCount(0);
  await expect(map.locator("svg.ride-map-plain")).toHaveCount(0);
  await expect(map.getByText(CREDIT)).toBeVisible();
  await expect
    .poll(() => broken.some((u) => /\/broken\/\d+\/\d+\/\d+\.png$/.test(u)))
    .toBe(true);
  await expect(map.locator(".maplibregl-canvas")).toHaveCount(1);
  await expect(map.getByRole("status")).toHaveCount(0);
});

test("2208-S2 a style that fails twice is tried a third time at 390", async ({
  page,
}) => {
  const seen = await mapSetUp(page, burstRide);
  let styleTries = 0;
  await page.route("https://tiles.openfreemap.org/styles/dark", (route) => {
    styleTries += 1;
    return styleTries <= 2 ? route.abort() : route.fallback();
  });
  const map = await openBurst(page);
  await expect.poll(() => styleTries).toBe(3);
  await expect(map.locator(".maplibregl-canvas")).toHaveCount(1);
  await expect(map.getByRole("status")).toHaveCount(0);
  await expect(map.locator("svg.ride-map-plain")).toHaveCount(0);
  await expect(map.getByText(CREDIT)).toBeVisible();
  expect(seen.tiles).toEqual(["https://tiles.openfreemap.org/styles/dark"]);
});

test("2208-S3 Try again asks for the style once more at 390", async ({
  page,
}) => {
  await mapSetUp(page, burstRide);
  let styleTries = 0;
  let down = true;
  await page.route("https://tiles.openfreemap.org/styles/dark", (route) => {
    styleTries += 1;
    return down ? route.abort() : route.fallback();
  });
  const map = await openBurst(page);
  await expect(map.getByRole("status")).toHaveText(PLAIN_TEXT);
  const retry = map.getByRole("button", { name: "Try again", exact: true });
  const box = await retry.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  expect(styleTries).toBe(3);
  expect(await layoutFaults(page)).toEqual([]);
  await expect(map.locator(".maplibregl-canvas")).toHaveCount(0);
  down = false;
  await retry.click();
  await expect.poll(() => styleTries).toBe(4);
  await expect(map.locator(".maplibregl-canvas")).toHaveCount(1);
  await expect(map.getByRole("status")).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await expect(map.locator("svg.ride-map-plain")).toHaveCount(0);
  await expect(map.getByText(CREDIT)).toBeVisible();
  expect(await layoutFaults(page)).toEqual([]);
});

const cardSummary = (
  name: string,
  startedAt: number,
  averagePower: number,
  powerGraph: object[],
) => ({
  name,
  startedAt,
  durationSeconds: 60,
  load: 1,
  plannedLoad: null,
  loadSource: "power",
  outdoor: true,
  averagePower,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph,
});

for (const [width, height] of [[1280, 180]] as const) {
  test(`2213-S3 an outdoor Ride card shows its route shape, coloured by effort, at ${width}`, async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/records-rides")) requests.push(r.url());
    });
    const seen = await mapSetUp(page, [
      {
        id: "burst",
        name: "Burst ride",
        at: START_MS,
        lines: burstRide.flatMap((r) => r.lines),
        summary: cardSummary("Burst ride", START_MS, 160, [
          { percentOfFtp: 50, zone: 0 },
          { percentOfFtp: 200, zone: 6 },
        ]),
      },
      {
        id: "flat",
        name: "Flat ride",
        at: START_MS + 7_200_000,
        lines: outdoorLines(START_MS + 7_200_000, {
          power: 100,
          heartRate: 150,
          positioned: false,
        }),
        summary: cardSummary("Flat ride", START_MS + 7_200_000, 100, [
          { percentOfFtp: 50, zone: 0 },
          { percentOfFtp: 60, zone: 1 },
        ]),
      },
    ]);
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    const card = page
      .locator(".ride-menu-host")
      .filter({ hasText: "Burst ride" });
    await expect
      .poll(() =>
        card
          .locator("svg.calendar-route polyline")
          .evaluateAll((els) => els.map((e) => e.getAttribute("stroke"))),
      )
      .toEqual([
        "var(--color-zone-1)",
        "var(--color-zone-2)",
        "var(--color-zone-3)",
        "var(--color-zone-4)",
      ]);
    const route = card.getByRole("img", { name: "Route, coloured by Zone" });
    await expect(route).toHaveCount(1);
    await expect(card.locator("svg.calendar-graph")).toHaveCount(0);
    const box = await route.boundingBox();
    expect(Math.round(box?.height ?? 0)).toBe(height);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
    const flat = page
      .locator(".ride-menu-host")
      .filter({ hasText: "Flat ride" });
    await expect(flat.locator("svg.calendar-route")).toHaveCount(0);
    await expect(flat.locator("svg.calendar-graph")).toHaveCount(1);
    expect(
      await flat
        .locator("svg.calendar-graph rect")
        .evaluateAll((els) => els.map((e) => e.getAttribute("fill"))),
    ).toEqual(["var(--color-zone-1)", "var(--color-zone-2)"]);
    expect(requests.filter((u) => /[?&](stored|ride)=/.test(u))).toEqual([]);
    expect(seen.code).toEqual([]);
    expect(seen.tiles).toEqual([]);
    expect(await layoutFaults(page)).toEqual([]);
  });
}

const streetRides = () => [
  {
    id: "burst",
    name: "Burst ride",
    at: START_MS,
    lines: burstRide.flatMap((r) => r.lines),
    summary: cardSummary("Burst ride", START_MS, 160, [
      { percentOfFtp: 50, zone: 0 },
      { percentOfFtp: 200, zone: 6 },
    ]),
  },
  {
    id: "flat",
    name: "Flat ride",
    at: START_MS + 7_200_000,
    lines: outdoorLines(START_MS + 7_200_000, {
      power: 100,
      heartRate: 150,
      positioned: false,
    }),
    summary: cardSummary("Flat ride", START_MS + 7_200_000, 100, [
      { percentOfFtp: 50, zone: 0 },
      { percentOfFtp: 60, zone: 1 },
    ]),
  },
];

const burstStrokes = [
  "var(--color-zone-1)",
  "var(--color-zone-2)",
  "var(--color-zone-3)",
  "var(--color-zone-4)",
];

test("2216-S1 a phone outdoor Ride card shows a still street map of its route", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/records-rides")) requests.push(r.url());
  });
  const seen = await mapSetUp(page, streetRides());
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const card = page
    .locator(".ride-menu-host")
    .filter({ hasText: "Burst ride" });
  const street = card.getByRole("img", {
    name: "Street map of the route, coloured by Zone",
  });
  await expect(street).toBeVisible();
  await expect
    .poll(async () =>
      Math.round(((await street.boundingBox())?.height ?? 0) * 10),
    )
    .toBe(3000);
  const box = await street.boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  await expect.poll(() => card.locator(".maplibregl-canvas").count()).toBe(1);
  await expect(card.locator("svg.calendar-route")).toHaveCount(0);
  await expect(card.locator("svg.calendar-graph")).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Zoom in" })).toHaveCount(0);
  await expect(card).toContainText(
    "OpenFreeMap © OpenMapTiles Data from OpenStreetMap",
  );
  const flat = page.locator(".ride-menu-host").filter({ hasText: "Flat ride" });
  await expect(flat.locator("svg.calendar-graph")).toHaveCount(1);
  await expect(flat.locator(".calendar-card-map")).toHaveCount(0);
  await expect
    .poll(() => seen.tiles)
    .toEqual(["https://tiles.openfreemap.org/styles/dark"]);
  expect(requests.filter((u) => /[?&](stored|ride)=/.test(u))).toEqual([]);
  expect(await layoutFaults(page)).toEqual([]);
  await street.click();
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
});

test("2216-S2 only cards near the screen hold a street map", async ({
  page,
}) => {
  const seen = await mapSetUp(
    page,
    Array.from({ length: 12 }, (_, k) => ({
      id: `near${k}`,
      name: `Ride ${k}`,
      at: START_MS - k * 86_400_000,
      lines: outdoorLines(START_MS - k * 86_400_000, {
        power: 100,
        heartRate: 150,
        positioned: true,
      }),
      summary: cardSummary(`Ride ${k}`, START_MS - k * 86_400_000, 100, [
        { percentOfFtp: 50, zone: 0 },
      ]),
    })),
  );
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const ride = (k: number) =>
    page
      .locator(".ride-menu-host")
      .filter({ hasText: new RegExp(`Ride ${k}(?!\\d)`) });
  await expect
    .poll(() => ride(0).locator(".maplibregl-canvas").count())
    .toBe(1);
  await expect(ride(11).locator(".maplibregl-canvas")).toHaveCount(0);
  expect(seen.tiles.length).toBeLessThan(12);
  expect(await page.locator(".maplibregl-canvas").count()).toBeLessThanOrEqual(
    9,
  );
  await ride(11).scrollIntoViewIfNeeded();
  await expect
    .poll(() => ride(11).locator(".maplibregl-canvas").count())
    .toBe(1);
  await expect
    .poll(() => ride(0).locator(".maplibregl-canvas").count())
    .toBe(0);
  expect(await page.locator(".maplibregl-canvas").count()).toBeLessThanOrEqual(
    9,
  );
});

test("2216-S3 a failing map style leaves the 300 px route shape", async ({
  page,
}) => {
  await mapSetUp(page, streetRides().slice(0, 1));
  let styleTries = 0;
  await page.route("https://tiles.openfreemap.org/styles/**", (route) => {
    styleTries += 1;
    return route.abort();
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const card = page
    .locator(".ride-menu-host")
    .filter({ hasText: "Burst ride" });
  const route = card.getByRole("img", { name: "Route, coloured by Zone" });
  await expect(route).toBeVisible();
  await expect
    .poll(async () =>
      Math.round(((await route.boundingBox())?.height ?? 0) * 10),
    )
    .toBe(3000);
  await expect
    .poll(() =>
      card
        .locator("svg.calendar-route polyline")
        .evaluateAll((els) => els.map((e) => e.getAttribute("stroke"))),
    )
    .toEqual(burstStrokes);
  expect(styleTries).toBe(3);
  await expect(card.locator(".maplibregl-canvas")).toHaveCount(0);
  await expect(card.locator(".calendar-card-map")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2216-S3 map code that cannot load leaves the 300 px route shape", async ({
  page,
}) => {
  const seen = await mapSetUp(page, streetRides().slice(0, 1));
  await page.route(/\/assets\/(routeMap|maplibre)[^/]*\.js$/, (route) =>
    route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const card = page
    .locator(".ride-menu-host")
    .filter({ hasText: "Burst ride" });
  const route = card.getByRole("img", { name: "Route, coloured by Zone" });
  await expect(route).toBeVisible();
  await expect
    .poll(async () =>
      Math.round(((await route.boundingBox())?.height ?? 0) * 10),
    )
    .toBe(3000);
  await expect
    .poll(() =>
      card
        .locator("svg.calendar-route polyline")
        .evaluateAll((els) => els.map((e) => e.getAttribute("stroke"))),
    )
    .toEqual(burstStrokes);
  await expect.poll(() => seen.code.length).toBeGreaterThanOrEqual(1);
  expect(seen.tiles).toEqual([]);
});

for (const width of [390, 1280]) {
  test(`2219-S2 an outdoor Ride's page has its menu and no delete button at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, streetRides().slice(0, 1));
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const button = page.getByRole("button", { name: "Actions for Burst ride" });
    await expect(button).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Delete this Ride…" }),
    ).toHaveCount(0);
    await expect(page.locator(".outdoor-panel p").first()).toHaveText(
      "Outdoor Ride. Load 1 (from power).",
    );
    await button.click();
    await expect(
      page
        .getByRole("menu", { name: "Actions for Burst ride" })
        .getByRole("menuitem"),
    ).toHaveText([
      "Ride today",
      "Download .fit",
      "Upload to intervals.icu",
      "Strava upload page",
      "Delete this Ride…",
    ]);
    expect(await layoutFaults(page), "outdoor Ride menu").toEqual([]);
  });
}

for (const width of [390, 1280]) {
  test(`2222-S1 a Ride's page starts with the day and time, the name and the card's three numbers at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, streetRides().slice(0, 1));
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const when = page.locator(".ride-page-when");
    await expect(when).toBeVisible();
    const wanted = await page.evaluate(
      (ms) =>
        `${new Date(ms).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
      START_MS,
    );
    await expect(when).toHaveText(wanted);
    await expect(when).toHaveCSS("font-size", "14px");
    await expect(when).toHaveCSS("color", "rgb(154, 161, 180)");
    const name = page.locator(".ride-page-name");
    await expect(name).toHaveText("Outdoor Ride");
    expect(await name.evaluate((e) => e.tagName)).toBe("H2");
    await expect(name).toHaveCSS("font-size", "28px");
    const main = await page.locator("main#main").boundingBox();
    const nameBox = await name.boundingBox();
    if (!main || !nameBox) throw new Error("no boxes");
    expect(Math.round(nameBox.x)).toBe(Math.round(main.x + 20));
    const dts = page.locator(".ride-page .ride-card-numbers dt");
    const dds = page.locator(".ride-page .ride-card-numbers dd");
    await expect(dts).toHaveText(["Distance", "Time", "Load"]);
    await expect(dds).toHaveText(["–", "1m", "1"]);
    for (let i = 0; i < 3; i++) {
      await expect(dds.nth(i)).toHaveCSS("font-size", "26px");
      const t = await dts.nth(i).boundingBox();
      const d = await dds.nth(i).boundingBox();
      if (!t || !d) throw new Error("no boxes");
      expect(Math.round(t.y + t.height)).toBeLessThanOrEqual(Math.round(d.y));
    }
    const top = async (l: Locator) =>
      Math.round((await l.boundingBox())?.y ?? 0);
    const bottom = async (l: Locator) => {
      const b = await l.boundingBox();
      return Math.round((b?.y ?? 0) + (b?.height ?? 0));
    };
    const numbers = page.locator(".ride-page .ride-card-numbers");
    expect(await bottom(when)).toBeLessThanOrEqual(await top(name));
    expect(await bottom(name)).toBeLessThanOrEqual(await top(numbers));
    expect(await bottom(numbers)).toBeLessThanOrEqual(
      await top(page.locator(".ride-page-summary").first()),
    );
    expect(await layoutFaults(page)).toEqual([]);
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    await expect(when).toHaveCSS("color", "rgb(84, 93, 112)");
  });
}

const rounded = (b: {
  x: number;
  y: number;
  width: number;
  height: number;
}) => ({
  x: Math.round(b.x),
  y: Math.round(b.y),
  width: Math.round(b.width),
  height: Math.round(b.height),
});

const boxOf = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error("no box");
  return b;
};

for (const width of [390, 1280]) {
  test(`2225-S1 an outdoor Ride's page opens on a 380 px map with Back, the menu and the switch on it at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, streetRides().slice(0, 1));
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    await expect(page.locator(".ride-map-view .ride-map-box")).toBeVisible();
    const region = page.getByRole("region", { name: "Route map" });
    const mapBox = region.locator(".ride-map-box");
    const main = page.locator("main#main");
    await expect
      .poll(async () => rounded(await boxOf(mapBox)))
      .toEqual({
        x: Math.round((await boxOf(main)).x),
        y: 0,
        width: Math.round((await boxOf(main)).width),
        height: 380,
      });
    const m = await boxOf(mapBox);
    const back = page.getByRole("button", { name: "Back", exact: true });
    expect(rounded(await boxOf(back))).toEqual({
      x: Math.round(m.x) + 16,
      y: 12,
      width: 44,
      height: 44,
    });
    const menu = page.getByRole("button", { name: "Actions for Burst ride" });
    const a = await boxOf(menu);
    expect(Math.round(a.x + a.width)).toBe(Math.round(m.x + m.width) - 16);
    expect(Math.round(a.y)).toBe(12);
    expect(Math.round(a.width)).toBe(44);
    expect(Math.round(a.height)).toBe(44);
    const group = region.getByRole("group", { name: "Average over" });
    const g = await boxOf(group);
    expect(Math.round(g.x + g.width)).toBe(Math.round(m.x + m.width) - 16);
    expect(Math.round(g.y + g.height)).toBe(366);
    const three = group.getByRole("button", { name: "3 s", exact: true });
    const thirty = group.getByRole("button", { name: "30 s", exact: true });
    await expect(three).toHaveAttribute("aria-pressed", "true");
    const bg = (l: Locator) =>
      l.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(await bg(three)).not.toBe(await bg(thirty));
    const zoom = region.getByRole("button", { name: "Zoom in" });
    if (width === 390) await expect(zoom).toBeHidden();
    else
      await expect
        .poll(async () => {
          const z = await boxOf(zoom);
          return (
            Math.round(z.x) >= Math.round(m.x) &&
            Math.round(z.x + z.width) <= Math.round(m.x + m.width / 2) &&
            Math.round(z.y + z.height) <= 380
          );
        })
        .toBe(true);
    const credit = region.getByText(CREDIT);
    await expect(credit).toBeVisible();
    const cb = await boxOf(credit);
    expect(Math.round(cb.y + cb.height)).toBe(380);
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    expect(await bg(back)).toBe("rgba(255, 255, 255, 0.85)");
    await back.focus();
    await page.keyboard.press("Tab");
    await expect(menu).toBeFocused();
    await page.keyboard.press("Enter");
    const list = page.getByRole("menu", { name: "Actions for Burst ride" });
    await expect(list).toBeVisible();
    await expect(list.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(back).toBeVisible();
    expect(await layoutFaults(page)).toEqual([]);
  });
}

test("2225-S2 an outdoor Ride with no route starts with its chart under Back and the menu", async ({
  page,
}) => {
  await mapSetUp(page, [
    {
      id: "noroute",
      name: "No route ride",
      at: START_MS,
      lines: outdoorLines(START_MS, {
        power: 200,
        heartRate: 150,
        positioned: false,
      }),
    },
  ]);
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const answer = page.waitForResponse((r) =>
    r.url().includes("/api/records-rides?stored=noroute"),
  );
  await openRideByName(page, "No route ride");
  await answer;
  await expect(
    page.locator(".ride-page-actions + .history-chart"),
  ).toBeVisible();
  await expect(page.locator(".history-chart")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Route map" })).toHaveCount(0);
  await expect(page.locator(".ride-map--waiting")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Back", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Actions for No route ride" }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const c = await boxOf(page.locator(".history-chart").first());
      const w = await boxOf(page.locator(".ride-page-when"));
      return c.y + c.height <= w.y;
    })
    .toBe(true);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2225-S3 the plain route fills the 380 px map area with Back on it", async ({
  page,
}) => {
  await mapSetUp(page, streetRides().slice(0, 1));
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await openRideByName(page, "Burst ride");
  const plain = page.locator(".ride-map-view svg.ride-map-plain");
  await expect(plain).toBeVisible();
  expect(rounded(await boxOf(plain))).toEqual({
    x: 0,
    y: 0,
    width: 390,
    height: 380,
  });
  const back = await boxOf(
    page.getByRole("button", { name: "Back", exact: true }),
  );
  expect(Math.round(back.x)).toBe(16);
  expect(Math.round(back.y)).toBe(12);
  const region = page.getByRole("region", { name: "Route map" });
  const status = region.getByRole("status");
  await expect(status).toHaveText(PLAIN_TEXT);
  expect(Math.round((await boxOf(status)).y)).toBeGreaterThanOrEqual(380);
  await expect(region.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(await layoutFaults(page)).toEqual([]);
});

for (const width of [390, 1280]) {
  test(`2230-S1 a Ride's page shows time in zones as coloured bars at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await mapSetUp(page, burstRide);
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    await expect(
      page.getByRole("heading", {
        name: "Time in zones",
        exact: true,
        level: 3,
      }),
    ).toBeVisible();
    const power = page.getByRole("list", { name: "Time in power zones" });
    await expect(power.getByRole("listitem")).toHaveText([
      "Z1 Active recovery 50s 83%",
      "Z2 Endurance 0s 0%",
      "Z3 Tempo 0s 0%",
      "Z4 Threshold 0s 0%",
      "Z5 VO2max 0s 0%",
      "Z6 Anaerobic 0s 0%",
      "Z7 Neuromuscular 10s 17%",
    ]);
    await expect(
      page
        .getByRole("list", { name: "Time in heart-rate zones" })
        .getByRole("listitem"),
    ).toHaveText([
      "Z1 Active recovery 0s 0%",
      "Z2 Endurance 1m 100%",
      "Z3 Tempo 0s 0%",
      "Z4 Threshold 0s 0%",
      "Z5 VO2max 0s 0%",
    ]);
    await expect
      .poll(() =>
        power.locator(".ride-zones-row").evaluateAll((rows) =>
          rows.map((row) => {
            const fill = row.querySelector(".ride-zones-fill");
            return fill instanceof HTMLElement
              ? getComputedStyle(fill).backgroundColor
              : "";
          }),
        ),
      )
      .toEqual([
        "rgb(154, 163, 178)",
        "rgb(47, 143, 255)",
        "rgb(62, 207, 122)",
        "rgb(255, 217, 59)",
        "rgb(255, 138, 31)",
        "rgb(240, 50, 74)",
        "rgb(199, 125, 255)",
      ]);
    await expect
      .poll(() =>
        power.locator(".ride-zones-row").evaluateAll((rows) =>
          rows.map((row) => {
            const fill = row.querySelector(".ride-zones-fill");
            const bar = row.querySelector(".ride-zones-bar");
            if (!(fill instanceof HTMLElement) || !(bar instanceof HTMLElement))
              return -2;
            const bw = bar.getBoundingClientRect().width;
            return bw === 0
              ? -1
              : Math.round((fill.getBoundingClientRect().width / bw) * 100);
          }),
        ),
      )
      .toEqual([83, 0, 0, 0, 0, 0, 17]);
    const hidden = await power
      .locator(".visually-hidden")
      .first()
      .boundingBox();
    expect(Math.round(hidden?.width ?? 99)).toBeLessThanOrEqual(1);
    await expect(
      page.getByRole("region", { name: "Route map" }).getByRole("list"),
    ).toHaveCount(0);
    const heading = page.getByRole("heading", {
      name: "Time in zones",
      exact: true,
      level: 3,
    });
    await expect(heading).toHaveCSS("font-size", "18px");
    await expect(heading).toHaveCSS("margin-top", "28px");
    const name = page.locator(".ride-zones-name").first();
    await expect(name).toHaveCSS("font-size", "14px");
    await expect(name).toHaveCSS("color", "rgb(154, 161, 180)");
    await expect(page.locator(".ride-page table:not(.u-legend)")).toHaveCount(
      0,
    );
    expect(await layoutFaults(page)).toEqual([]);
  });

  test(`2230-S2 a Ride's page shows its bests once, side by side, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await mapSetUp(page, burstRide);
    await page.route(
      (url) =>
        url.pathname === "/api/records-rides" &&
        url.searchParams.get("rideBests") === "1",
      (route) =>
        route.fulfill({
          json: {
            rides: [
              {
                id: "older",
                startedAt: START_MS - 86_400_000,
                bests: [300, 200, null, null],
                outdoor: false,
              },
            ],
          },
        }),
    );
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const list = page.getByRole("list", { name: "Your bests" });
    await expect(list).toBeVisible();
    const items = list.getByRole("listitem");
    await expect(items).toHaveText([
      "5 s 400\u00a0W New best",
      "1 min 150\u00a0W",
    ]);
    const first = await items.nth(0).boundingBox();
    const second = await items.nth(1).boundingBox();
    expect(Math.round(first?.y ?? -1)).toBe(Math.round(second?.y ?? -2));
    await expect(page.locator(".ride-bests-value").first()).toHaveCSS(
      "font-size",
      "24px",
    );
    await expect(page.locator(".ride-bests-label").first()).toHaveCSS(
      "font-size",
      "14px",
    );
    await expect(page.getByText("Your bests", { exact: true })).toHaveCount(1);
    await expect(page.getByText("New best", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Bests on this Ride")).toHaveCount(0);
    expect(await layoutFaults(page)).toEqual([]);
  });
}

for (const width of [390, 1280]) {
  test(`2232-S1 a Ride's page has a short summary, What it built and More numbers at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await mapSetUp(page, burstRide);
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const summary = page.locator(".ride-page-summary");
    await expect(summary).toBeVisible();
    await expect(summary).toHaveText(
      "Easy riding with repeated hard efforts. This was hard work. Take an easy day before your next hard Ride.",
    );
    await expect(summary).toHaveCSS("font-size", "16px");
    const box = async (sel: string) => {
      const b = await page.locator(sel).first().boundingBox();
      if (!b) throw new Error(sel);
      return b;
    };
    const nums = await box(".ride-page .ride-card-numbers");
    const sum = await box(".ride-page-summary");
    const chart = await box(".history-chart");
    expect(Math.round(nums.y + nums.height)).toBeLessThanOrEqual(
      Math.round(sum.y),
    );
    expect(Math.round(sum.y + sum.height)).toBeLessThanOrEqual(
      Math.round(chart.y),
    );
    const built = page.getByRole("heading", {
      name: "What it built",
      exact: true,
      level: 3,
    });
    await expect(built).toBeVisible();
    await expect(built).toHaveCSS("font-size", "18px");
    await expect(built).toHaveCSS("margin-top", "28px");
    await expect(page.locator(".ride-debrief p")).toHaveText(
      "Sprint power: more power for a few seconds.",
    );
    for (const name of ["Debrief", "The Ride", "Take away"])
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toHaveCount(0);
    const more = page.locator(".ride-more > summary");
    await expect(more).toBeVisible();
    await expect(more).toHaveText("More numbers");
    await expect(more).toHaveCSS("font-size", "18px");
    await expect(page.locator("details.ride-more")).toHaveCSS(
      "margin-top",
      "28px",
    );
    await expect(page.locator("details.ride-more")).not.toHaveAttribute(
      "open",
      /.*/,
    );
    await expect(
      page.getByText("Normalized power", { exact: true }),
    ).toBeHidden();
    await expect(page.locator(".ride-page .stat-pill")).toHaveCount(0);
    await more.click();
    await expect(page.locator(".ride-more dt")).toHaveText([
      "Duration (ridden)",
      "Average power",
      "Normalized power",
      "Work",
      "Intensity",
      "Load",
    ]);
    await expect(page.locator(".ride-more dd")).toHaveText([
      "1m",
      "150 W",
      "131 W",
      "9 kJ",
      "0.65",
      "1",
    ]);
    const dt = page.locator(".ride-more dt").first();
    await expect(dt).toHaveCSS("font-size", "14px");
    await expect(dt).toHaveCSS("color", "rgb(154, 161, 180)");
    await expect(page.locator(".ride-more dd").first()).toHaveCSS(
      "font-size",
      "16px",
    );
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    await expect(dt).toHaveCSS("color", "rgb(84, 93, 112)");
    await expect(
      page.locator(".ride-more .outdoor-panel p").first(),
    ).toHaveText("Outdoor Ride. Load 1 (from power).");
    expect(await layoutFaults(page)).toEqual([]);
  });
}

for (const width of [390, 1280]) {
  test(`2235-S1 a Ride's page has the approved spacing at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, streetRides().slice(0, 1));
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    await expect(page.locator(".ride-page-summary")).toBeVisible();
    const built = page.getByRole("heading", {
      name: "What it built",
      exact: true,
      level: 3,
    });
    await expect(built).toBeVisible();
    const edge = async (
      sel: Locator,
      k: "top" | "bottom" | "left" | "right",
    ) => {
      const b = await boxOf(sel);
      return Math.round(
        k === "top"
          ? b.y
          : k === "bottom"
            ? b.y + b.height
            : k === "left"
              ? b.x
              : b.x + b.width,
      );
    };
    const L = (s: string) => page.locator(s).first();
    const m = L(".ride-map-box");
    const numbers = L(".ride-page .ride-card-numbers");
    const zonesH = L(".ride-zones-section > h3");
    const debriefP = L(".ride-debrief h3 + p");
    await expect
      .poll(async () => [
        (await edge(L(".ride-page-when"), "top")) - (await edge(m, "bottom")),
        (await edge(L(".ride-page-name"), "top")) -
          (await edge(L(".ride-page-when"), "bottom")),
        (await edge(numbers, "top")) -
          (await edge(L(".ride-page-name"), "bottom")),
        (await edge(L(".ride-page-summary"), "top")) -
          (await edge(numbers, "bottom")),
        (await edge(built, "top")) -
          (await edge(L(".ride-bests-section"), "bottom")),
        (await edge(debriefP, "top")) - (await edge(built, "bottom")),
        (await edge(zonesH, "top")) -
          (await edge(L(".history-chart"), "bottom")),
        (await edge(L(".ride-zones-section > h3 + *"), "top")) -
          (await edge(zonesH, "bottom")),
      ])
      .toEqual([20, 4, 16, 18, 28, 12, 28, 12]);
    const w = await boxOf(page.locator("main#main"));
    expect(await edge(L(".ride-page-name"), "left")).toBe(Math.round(w.x) + 20);
    expect(await edge(L(".ride-page-summary"), "right")).toBe(
      Math.round(w.x + w.width) - 20,
    );
    const css = (l: Locator, p: string) =>
      l.evaluate((e, q) => getComputedStyle(e).getPropertyValue(q), p);
    expect(await css(L(".ride-page-name"), "font-size")).toBe("28px");
    expect(await css(built, "font-size")).toBe("18px");
    expect(await css(zonesH, "font-size")).toBe("18px");
    const dt = L(".ride-page .ride-card-numbers dt");
    expect(await css(dt, "font-size")).toBe("14px");
    expect(await css(dt, "color")).toBe("rgb(154, 161, 180)");
    expect(await css(L(".ride-page .ride-card-numbers dd"), "font-size")).toBe(
      "26px",
    );
    expect(await css(L(".ride-page-summary"), "font-size")).toBe("16px");
    expect(await css(L(".ride-page-summary"), "line-height")).toBe("24px");
    expect(await layoutFaults(page)).toEqual([]);
  });

  test(`2235-S2 a Ride's map has glass controls and its credit on it at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, streetRides().slice(0, 1));
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "Burst ride");
    const region = page.getByRole("region", { name: "Route map" });
    await expect(
      region.locator(".ride-map-view .ride-map-credit"),
    ).toBeVisible();
    const m = rounded(await boxOf(region.locator(".ride-map-box")));
    const back = page.getByRole("button", { name: "Back", exact: true });
    const menu = page.getByRole("button", { name: "Actions for Burst ride" });
    const group = region.getByRole("group", { name: "Average over" });
    const three = group.getByRole("button", { name: "3 s", exact: true });
    const thirty = group.getByRole("button", { name: "30 s", exact: true });
    const credit = region.locator(".ride-map-credit");
    const g = rounded(await boxOf(group));
    const c = rounded(await boxOf(credit));
    expect(rounded(await boxOf(back))).toEqual({
      x: m.x + 16,
      y: 12,
      width: 44,
      height: 44,
    });
    const a = rounded(await boxOf(menu));
    expect([a.x + a.width, a.y, a.width, a.height]).toEqual([
      m.x + m.width - 16,
      12,
      44,
      44,
    ]);
    const css = (l: Locator, p: string) =>
      l.evaluate((e, q) => getComputedStyle(e).getPropertyValue(q), p);
    for (const b of [back, menu]) {
      expect(await css(b, "border-top-width")).toBe("0px");
      expect(await css(b, "border-top-left-radius")).toBe("50%");
      expect(await css(b, "background-color")).toBe("rgba(23, 26, 35, 0.85)");
    }
    expect(g.x + g.width).toBe(m.x + m.width - 16);
    expect(g.y + g.height).toBe(366);
    expect(await css(group, "border-top-left-radius")).toBe("999px");
    expect(await css(group, "background-color")).toBe("rgba(23, 26, 35, 0.85)");
    const t = rounded(await boxOf(three));
    const th = rounded(await boxOf(thirty));
    expect([t.width, t.height, th.width, th.height]).toEqual([48, 44, 48, 44]);
    expect(th.x).toBe(t.x + t.width);
    expect(await css(three, "border-top-width")).toBe("0px");
    expect(await css(thirty, "border-top-width")).toBe("0px");
    await expect(three).toHaveAttribute("aria-pressed", "true");
    expect(await css(three, "background-color")).toBe("rgb(124, 156, 255)");
    expect(await css(thirty, "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(c.x).toBe(m.x);
    expect(c.y + c.height).toBe(m.y + m.height);
    expect(c.x + c.width).toBeLessThanOrEqual(g.x);
    expect(await credit.textContent()).toBe(CREDIT);
    expect(await css(credit, "font-size")).toBe("12px");
    expect(await css(credit, "color")).toBe("rgb(232, 234, 240)");
    expect(await css(credit, "background-color")).toBe(
      "rgba(23, 26, 35, 0.85)",
    );
    const zin = region.getByRole("button", { name: "Zoom in" });
    const zout = region.getByRole("button", { name: "Zoom out" });
    if (width === 390) {
      await expect(zin).toBeHidden();
      await expect(zout).toBeHidden();
    } else {
      await expect
        .poll(async () => {
          const z = await boxOf(zout);
          return Math.round(z.y + z.height) <= c.y;
        })
        .toBe(true);
      await expect
        .poll(async () => Math.round((await boxOf(zin)).x) >= m.x)
        .toBe(true);
    }
    expect(await layoutFaults(page)).toEqual([]);
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    const glass = "rgba(255, 255, 255, 0.85)";
    for (const b of [back, menu, group])
      expect(await css(b, "background-color")).toBe(glass);
    expect(await css(three, "background-color")).toBe("rgb(40, 73, 201)");
    expect(await css(credit, "color")).toBe("rgb(26, 29, 38)");
    expect(await css(credit, "background-color")).toBe(glass);
  });
}

test("2235-S3 the phone Calendar card's credit sits on its street map", async ({
  page,
}) => {
  await mapSetUp(page, streetRides());
  await page.setViewportSize({ width: 390, height: 800 });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const card = page
    .locator(".ride-menu-host")
    .filter({ hasText: "Burst ride" });
  const street = card.getByRole("img", {
    name: "Street map of the route, coloured by Zone",
  });
  const credit = card.locator(".calendar-card-map .calendar-card-map-credit");
  await expect(street).toBeVisible();
  await expect.poll(() => credit.count()).toBe(1);
  await expect
    .poll(async () => {
      const s = await boxOf(street);
      const c = await boxOf(credit);
      return {
        x: Math.round(c.x) - Math.round(s.x),
        bottom: Math.round(c.y + c.height) - Math.round(s.y + s.height),
      };
    })
    .toEqual({ x: 0, bottom: 0 });
  const s = await boxOf(street);
  const c = await boxOf(credit);
  expect(Math.round(c.x + c.width)).toBeLessThanOrEqual(
    Math.round(s.x + s.width),
  );
  expect(Math.round(s.height)).toBe(300);
  const css = (p: string) =>
    credit.evaluate((e, q) => getComputedStyle(e).getPropertyValue(q), p);
  expect(await credit.textContent()).toBe(CREDIT);
  expect(await css("font-size")).toBe("12px");
  expect(await css("color")).toBe("rgb(232, 234, 240)");
  expect(await css("background-color")).toBe("rgba(23, 26, 35, 0.85)");
  expect(await layoutFaults(page)).toEqual([]);
  await page.evaluate(() =>
    document.documentElement.setAttribute("data-theme", "light"),
  );
  expect(await css("color")).toBe("rgb(26, 29, 38)");
  expect(await css("background-color")).toBe("rgba(255, 255, 255, 0.85)");
});

const countDurability = async (page: Page) => {
  const seen = { asked: 0 };
  await page.route("**/api/records-rides*", async (route) => {
    if (route.request().url().includes("durability=1")) {
      seen.asked += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ rides: [] }),
      });
      return;
    }
    await route.fallback();
  });
  return seen;
};

for (const width of [390, 1280]) {
  test(`2237-S3 a heart-rate-only Ride's page leaves out the empty lines and sections at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, [
      {
        id: "hrroute",
        name: "HR map ride",
        at: START_MS,
        lines: outdoorLines(START_MS, {
          power: null,
          heartRate: 150,
          positioned: true,
        }),
      },
    ]);
    const seen = await countDurability(page);
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "HR map ride");
    await expect(page.getByRole("region", { name: "Route map" })).toBeVisible();
    await expect(
      page
        .getByRole("list", { name: "Time in heart-rate zones" })
        .getByRole("listitem"),
    ).toHaveText([
      "Z1 Active recovery 0s 0%",
      "Z2 Endurance 1m 100%",
      "Z3 Tempo 0s 0%",
      "Z4 Threshold 0s 0%",
      "Z5 VO2max 0s 0%",
    ]);
    const label = page.locator(".ride-zones-label");
    await expect(label).toHaveText(["Heart rate"]);
    const color = () => label.evaluate((e) => getComputedStyle(e).color);
    expect(await color()).toBe("rgb(154, 161, 180)");
    await expect(
      page.getByRole("heading", {
        name: "Time in zones",
        exact: true,
        level: 3,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Time in power zones" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Your bests", exact: true }),
    ).toHaveCount(0);
    for (const t of [
      "This Ride has no power data in the account.",
      "No power on this Ride, so no power zones.",
      "No power on this Ride, so no bests.",
    ])
      await expect(page.getByText(t)).toHaveCount(0);
    await expect.poll(() => seen.asked).toBeGreaterThan(0);
    await expect(
      page.getByRole("region", { name: "Heart-rate drift" }),
    ).toHaveCount(0);
    await expect(page.getByText(/^Nothing to measure/)).toHaveCount(0);
    const more = page.locator(".ride-more > summary");
    await expect(more).toHaveText("More numbers");
    await more.click();
    await expect(page.locator(".ride-more dt")).toHaveCount(0);
    await expect(
      page.locator(".ride-more .outdoor-panel p").first(),
    ).toHaveText("Outdoor Ride. Load 1 (from heart rate).");
    expect(await layoutFaults(page)).toEqual([]);
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    expect(await color()).toBe("rgb(84, 93, 112)");
    expect(await layoutFaults(page)).toEqual([]);
  });

  test(`2237-S4 an indoor Ride with no heart rate shows its Laps as a list at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, [
      {
        id: "nohr",
        name: "No HR ride",
        at: START_MS,
        lines: calendarRideLines(START_MS, null),
      },
    ]);
    const seen = await countDurability(page);
    await page.setViewportSize({ width, height: 800 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await openRideByName(page, "No HR ride");
    await expect(
      page.getByRole("list", { name: "Time in power zones" }),
    ).toBeVisible();
    await expect(page.locator(".ride-zones-label")).toHaveText(["Power"]);
    await expect(
      page.getByRole("list", { name: "Time in heart-rate zones" }),
    ).toHaveCount(0);
    for (const t of [
      "No heart rate on this Ride, so no heart-rate zones.",
      "Set your threshold heart rate in Settings to see heart-rate zones.",
    ])
      await expect(page.getByText(t)).toHaveCount(0);
    await expect.poll(() => seen.asked).toBeGreaterThan(0);
    await expect(
      page.getByRole("region", { name: "Heart-rate drift" }),
    ).toHaveCount(0);
    const laps = page.getByRole("region", { name: "Laps", exact: true });
    await expect(laps.locator("table")).toHaveCount(0);
    const heading = laps.getByRole("heading", {
      name: "Laps",
      exact: true,
      level: 3,
    });
    const css = (l: Locator, p: string) =>
      l.evaluate((e, q) => getComputedStyle(e).getPropertyValue(q), p);
    expect(await css(heading, "font-size")).toBe("18px");
    expect(await css(heading, "margin-top")).toBe("28px");
    await expect(laps.locator(".ride-lap-name")).toHaveText(["Warmup"]);
    await expect(laps.locator("dt")).toHaveText([
      "Start",
      "Length",
      "Avg power",
      "Target hit",
    ]);
    await expect(laps.locator("dd")).toHaveText([
      "0:00",
      "0:30",
      "150\u00a0W",
      "150%",
    ]);
    const dt = laps.locator("dt").first();
    expect(await css(dt, "font-size")).toBe("14px");
    expect(await css(dt, "color")).toBe("rgb(154, 161, 180)");
    expect(await css(laps.locator("dd").first(), "font-size")).toBe("16px");
    const li = laps.locator("li").first();
    expect(await css(li, "border-top-width")).toBe("0px");
    expect(await css(li, "background-color")).toBe("rgba(0, 0, 0, 0)");
    expect(await layoutFaults(page)).toEqual([]);
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    expect(await css(dt, "color")).toBe("rgb(84, 93, 112)");
    expect(await layoutFaults(page)).toEqual([]);
  });
}

const deskRides = () => {
  const day = 86_400_000;
  const flatAt = START_MS - day;
  const sweetAt = START_MS - 2 * day;
  return [
    ...streetRides().slice(0, 1),
    {
      id: "desk-flat",
      name: "Flat ride",
      at: flatAt,
      lines: outdoorLines(flatAt, {
        power: 100,
        heartRate: 150,
        positioned: false,
      }),
      summary: {
        ...cardSummary("Flat ride", flatAt, 100, [
          { percentOfFtp: 50, zone: 0 },
          { percentOfFtp: 60, zone: 1 },
        ]),
        durationSeconds: 20_000,
        distanceMeters: 100_500,
        load: 321,
      },
    },
    {
      id: "desk-sweet",
      name: "Sweet",
      at: sweetAt,
      lines: outdoorLines(sweetAt, {
        power: 150,
        heartRate: 150,
        positioned: false,
      }),
      summary: {
        ...cardSummary("Sweet", sweetAt, 150, [
          { percentOfFtp: 70, zone: 1 },
          { percentOfFtp: 80, zone: 2 },
        ]),
        outdoor: false,
        durationSeconds: 3600,
        load: 50,
      },
    },
  ];
};

for (const width of [1280, 1920]) {
  test(`2240-S1 the big screen Calendar shows roomy 400 px Ride cards with three numbers at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, deskRides());
    await page.setViewportSize({ width, height: 900 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await expect(page.locator(".calendar-desk-ride")).toHaveCount(3);
    const expected = [
      [
        "Burst ride",
        ["Distance", "Time", "Load"],
        ["–", "1m", "1"],
        "svg.calendar-route",
      ],
      [
        "Flat ride",
        ["Distance", "Time", "Load"],
        ["100.5 km", "5h33m", "321"],
        "svg.calendar-graph",
      ],
      [
        "Sweet",
        ["Time", "Avg power", "Load"],
        ["1h00m", "150 W", "50"],
        "svg.calendar-graph",
      ],
    ] as const;
    const cardOf = (name: string) =>
      page
        .locator(".ride-menu-host")
        .filter({ hasText: name })
        .locator(".calendar-desk-ride");
    for (const [name, dts, dds, picture] of expected) {
      const card = cardOf(name);
      await expect(card).toHaveCSS("min-height", "400px");
      await expect
        .poll(async () => Math.round((await card.boundingBox())?.height ?? 0))
        .toBeGreaterThanOrEqual(400);
      await expect
        .poll(async () => Math.round((await card.boundingBox())?.height ?? 0))
        .toBeLessThanOrEqual(440);
      await expect(card).toHaveCSS("border-top-width", "0px");
      await expect(card.locator(".ride-card-title b")).toHaveCSS(
        "font-size",
        "17px",
      );
      expect(
        await card.locator(".ride-card-numbers dt").allTextContents(),
      ).toEqual([...dts]);
      expect(
        await card.locator(".ride-card-numbers dd").allTextContents(),
      ).toEqual([...dds]);
      for (const dd of await card.locator(".ride-card-numbers dd").all()) {
        await expect(dd).toHaveCSS("font-size", "18px");
        await expect(dd).toHaveCSS("font-weight", "600");
        expect(Math.round((await dd.boundingBox())?.height ?? 0)).toBeLessThan(
          36,
        );
      }
      expect(
        Math.round((await card.locator(picture).boundingBox())?.height ?? 0),
      ).toBe(180);
      await expect(card.getByText("Avg HR")).toHaveCount(0);
      await expect(card.getByText("Outdoor", { exact: true })).toHaveCount(0);
    }
    const week = page.locator(".calendar-week").filter({
      has: page.locator(".calendar-desk-ride", { hasText: "Sweet" }),
    });
    const boxes = await week.locator(".calendar-day").evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    );
    expect(
      boxes.slice(1).map((b, i) => Math.round(b.left - (boxes[i]?.right ?? 0))),
    ).toEqual([16, 16, 16, 16, 16, 16]);
    const colours = {
      dark: ["rgb(34, 42, 68)", "rgb(23, 26, 35)"],
      light: ["rgb(227, 233, 255)", "rgb(255, 255, 255)"],
    } as const;
    for (const theme of ["dark", "light"] as const) {
      await page.evaluate(
        (t) => document.documentElement.setAttribute("data-theme", t),
        theme,
      );
      await expect(cardOf("Burst ride")).toHaveCSS(
        "background-color",
        colours[theme][0],
      );
      await expect(cardOf("Sweet")).toHaveCSS(
        "background-color",
        colours[theme][1],
      );
      await expect(cardOf("Flat ride")).toHaveCSS(
        "background-color",
        colours[theme][1],
      );
    }
    await cardOf("Sweet").focus();
    await expect(cardOf("Sweet")).toBeFocused();
    expect(await layoutFaults(page)).toEqual([]);
  });
}

const deskCard = (page: Page, name: string) =>
  page
    .locator(".ride-menu-host")
    .filter({ hasText: name })
    .locator(".calendar-desk-ride");

for (const width of [1280, 1920]) {
  test(`2244-S1 big screen Calendar Ride cards have no outline on any side at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, deskRides());
    await page.setViewportSize({ width, height: 900 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await expect(page.locator(".calendar-desk-ride")).toHaveCount(3);
    const sides = [
      "border-top-width",
      "border-right-width",
      "border-bottom-width",
      "border-left-width",
    ];
    for (const name of ["Burst ride", "Flat ride", "Sweet"]) {
      for (const side of sides) {
        await expect(deskCard(page, name)).toHaveCSS(side, "0px");
      }
    }
    await page.evaluate(() =>
      document.documentElement.setAttribute("data-theme", "light"),
    );
    for (const side of sides.slice(1)) {
      await expect(deskCard(page, "Sweet")).toHaveCSS(side, "0px");
    }
    expect(await layoutFaults(page)).toEqual([]);
  });
}

for (const width of [1280, 1920]) {
  test(`2241-S1 clicking a big screen Calendar Ride card opens the Ride and its three-dot button keeps the actions at ${width}`, async ({
    page,
  }) => {
    await mapSetUp(page, deskRides());
    await page.setViewportSize({ width, height: 900 });
    await completeSetup(page);
    await page.getByRole("button", { name: "Calendar" }).first().click();
    await deskCard(page, "Sweet").click();
    await expect(
      page
        .getByRole("button", { name: "Back" })
        .or(page.getByRole("menu", { name: "Actions for Sweet" })),
    ).toBeVisible();
    expect(await page.getByRole("menu").count()).toBe(0);
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await deskCard(page, "Flat ride").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: "Actions for Sweet" }).click();
    const menu = page.getByRole("menu", { name: "Actions for Sweet" });
    await expect(menu).toBeVisible();
    expect(await menu.getByRole("menuitem").allTextContents()).toEqual([
      "Ride today",
      "Download .fit",
      "Upload to intervals.icu",
      "Strava upload page",
      "Delete…",
    ]);
    expect(await layoutFaults(page)).toEqual([]);
  });
}
