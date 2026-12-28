import { expect, test } from "@playwright/test";
import { chooseCalendarView } from "./calendarMenu";
import {
  completeSetup,
  fakeAccount,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

const fake = await import("./fakeAccount").catch(() => undefined);

const send = (
  store: ReturnType<NonNullable<typeof fake>["accountStore"]> | undefined,
  method: string,
  path: string,
  body?: unknown,
) =>
  store?.answer({
    method,
    url: `http://127.0.0.1${path}`,
    body: body === undefined ? null : JSON.stringify(body),
  });

test("2087-S1 the fake account keeps what is saved to it and answers it back", () => {
  const store = fake?.accountStore();
  send(store, "PUT", "/api/records-rides", {
    id: "r1",
    startedAt: 1,
    durationSeconds: 60,
    load: 2,
    source: "power",
    name: "Morning",
    lines: ["{}"],
  });
  send(store, "PUT", "/api/records-plans", {
    date: "2026-12-30",
    name: "Threshold",
  });
  send(store, "PUT", "/api/records-workouts", { id: "w1", name: "Threshold" });
  send(store, "PUT", "/api/records-workouts", { id: "w2", name: "Gone" });
  send(store, "DELETE", "/api/records-workouts?id=w2");
  send(store, "PUT", "/api/records-settings", {
    key: "weight",
    value: 77,
    at: 6,
  });
  expect(send(store, "GET", "/api/records-rides")).toEqual({
    status: 200,
    json: {
      rides: [
        {
          id: "r1",
          startedAt: 1,
          durationSeconds: 60,
          load: 2,
          source: "power",
          name: "Morning",
          version: 1,
        },
      ],
      deleted: [],
      cursor: null,
      ids: ["r1"],
      missing: [],
    },
  });
  expect(send(store, "GET", "/api/records-plans")).toEqual({
    status: 200,
    json: { plans: [{ date: "2026-12-30", name: "Threshold" }] },
  });
  expect(send(store, "GET", "/api/records-workouts")).toEqual({
    status: 200,
    json: { workouts: [{ id: "w1", name: "Threshold" }] },
  });
  expect(send(store, "GET", "/api/records-settings")).toEqual({
    status: 200,
    json: { settings: [{ key: "weight", value: 77, at: 6 }] },
  });
});

test("2087-S2 a saved Ride is still in the account after a reload", async ({
  page,
}) => {
  await fakeAccount(page);
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.getByRole("button", { name: "Workouts" }).first().click();
  await saveWorkout(page, "Kept ride", "-10m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  const saved = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-rides"),
  );
  await page
    .getByRole("button", { name: "Finish and save", exact: true })
    .click();
  await saved;
  await page.reload();
  const answer = await page.evaluate(async () => {
    const r = await fetch("/api/records-rides");
    return { status: r.status, text: await r.text() };
  });
  expect(answer.status).toBe(200);
  const rides = JSON.parse(answer.text).rides;
  expect(rides).toHaveLength(1);
  expect(rides[0].name).toBe("Kept ride");
  expect(rides[0].version).toBe(1);
});

test("2087-S3 an address the fake account does not know answers 501 and is listed", async ({
  page,
}) => {
  const account = await fakeAccount(page);
  await completeSetup(page);
  const answer = await page.evaluate(async () => {
    const r = await fetch("/api/nowhere?x=1");
    return { status: r.status, text: await r.text() };
  });
  expect(answer.status).toBe(501);
  expect(answer.text).toBe(
    '{"error":"the fake account does not answer GET /api/nowhere?x=1"}',
  );
  expect(account?.unknown).toEqual(["GET /api/nowhere?x=1"]);
});

test("2087-S5 completing set-up alone gives the account its settings", async ({
  page,
}) => {
  await completeSetup(page);
  const answer = await page.evaluate(async () => {
    const r = await fetch("/api/records-settings");
    return { status: r.status, text: await r.text() };
  });
  expect(answer.status).toBe(200);
  expect(answer.text).toContain('{"key":"ftp","value":200,"at":1}');
  expect(answer.text).toContain(
    '{"key":"seasonPlanAsked","value":true,"at":1}',
  );
});

test("2098-S5 Finish stays on the Ride until the save and the Calendar list are in, then opens the Calendar", async ({
  page,
}) => {
  await fakeAccount(page);
  let putBody: Record<string, unknown> | null = null;
  let releasePut: () => void = () => undefined;
  const putHeld = new Promise<void>((r) => {
    releasePut = r;
  });
  let putReleased = false;
  let releaseList: () => void = () => undefined;
  const listHeld = new Promise<void>((r) => {
    releaseList = r;
  });
  let listTaken = false;
  const answer = () => ({
    rides: putBody ? [{ ...putBody, lines: undefined }] : [],
    plans: [],
    weeks: [],
  });
  await page.route("**/api/records-rides", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    putBody = JSON.parse(route.request().postData() ?? "{}");
    await putHeld;
    putReleased = true;
    return route.fallback();
  });
  await page.route("**/api/calendar**", async (route) => {
    if (putReleased && !listTaken) {
      listTaken = true;
      await listHeld;
    }
    return route.fulfill({ json: answer() });
  });
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.getByRole("button", { name: "Workouts" }).first().click();
  await saveWorkout(page, "Held ride", "-10m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page
    .getByRole("button", { name: "Finish and save", exact: true })
    .click();
  await expect(page.getByText("Saving your ride…")).toBeVisible();
  expect(page.url()).not.toMatch(/\/calendar$/);
  releasePut();
  await expect.poll(() => listTaken).toBe(true);
  expect(page.url()).not.toMatch(/\/calendar$/);
  releaseList();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.getByText("Just finished")).toBeVisible();
});

const T = Date.parse("2026-11-11T10:00:00Z");
const r1 = (lines: string[] = ["{}"]) => ({
  id: "r1",
  startedAt: T,
  durationSeconds: 1800,
  load: 40,
  source: "recorded",
  name: "Evening",
  summary: { name: "Evening", startedAt: T, durationSeconds: 1800, load: 40 },
  lines,
});
const plan = {
  date: "2026-11-12",
  name: "Threshold",
  text: "-10m 90%",
  load: 30,
};
const listed = {
  id: "r1",
  startedAt: T,
  durationSeconds: 1800,
  load: 40,
  name: "Evening",
  summary: { name: "Evening", startedAt: T, durationSeconds: 1800, load: 40 },
};
const held = (lines?: string[]) => {
  const store = fake?.accountStore();
  send(store, "PUT", "/api/records-rides", r1(lines));
  send(store, "PUT", "/api/records-plans", plan);
  return store;
};
const cal = (store: ReturnType<typeof held>, q: string) =>
  send(store, "GET", `/api/calendar${q}`);

test("2100-S1 the fake account answers the Calendar list", () => {
  expect(cal(held(), "?from=2026-11-01&to=2026-11-30&tz=0")).toEqual({
    status: 200,
    json: { rides: [listed], plans: [plan] },
  });
});

test("2100-S2 the Calendar list keeps to the range, the zone and deletes", () => {
  const store = held();
  const a = cal(store, "?from=2026-11-12&to=2026-11-30&tz=0");
  expect(a).toMatchObject({ json: { rides: [], plans: [plan] } });
  const b = cal(store, "?from=2026-11-12&to=2026-11-30&tz=-840");
  expect(b).toMatchObject({ json: { rides: [listed] } });
  send(store, "DELETE", "/api/records-rides?id=r1");
  const c = cal(store, "?from=2026-11-01&to=2026-11-30&tz=0");
  expect(c).toMatchObject({ json: { rides: [] } });
});

test("2100-S3 the Calendar list refuses a missing range", () => {
  const store = held();
  expect(cal(store, "")).toEqual({
    status: 400,
    json: { error: "Bad date range." },
  });
  expect(send(store, "GET", "/api/coach-debrief")).toMatchObject({
    status: 503,
  });
});

test("2100-S4 the fake account answers a stored Ride's lines and analysis", async () => {
  const { analyseRide } = await import("../packages/core/src/index");
  const start = T;
  const objs: object[] = [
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
  const lines = objs.map((o) => JSON.stringify(o));
  const store = held(lines);
  expect(send(store, "GET", "/api/records-rides?stored=r1")).toEqual({
    status: 200,
    json: { lines },
  });
  const one = send(store, "GET", "/api/records-rides?ride=r1");
  expect(one).toEqual({
    status: 200,
    json: { analysis: analyseRide(lines), hasPower: true },
  });
  const none = { status: 404, json: { error: "No such Ride." } };
  expect(send(store, "GET", "/api/records-rides?ride=nope")).toEqual(none);
  expect(send(store, "GET", "/api/records-rides?stored=nope")).toEqual(none);
  const all = send(store, "GET", "/api/records-rides?since=0");
  expect(JSON.stringify(all)).not.toContain('"lines"');
});

const NOT_SAVED =
  "Your ride isn't saved to your account yet. It's safe on this device.";

const finishSimulated = async (page: import("@playwright/test").Page) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.getByRole("button", { name: "Workouts" }).first().click();
  await saveWorkout(page, "Held ride", "-10m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(30_000);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page
    .getByRole("button", { name: "Finish and save", exact: true })
    .click();
};

for (const how of ["500", "abort"] as const) {
  test(`2104-S3 a save that fails (${how}) says it isn't saved, and Try again leaves one Ride`, async ({
    page,
  }) => {
    const store = await fakeAccount(page);
    let first = true;
    await page.route("**/api/records-rides", async (route) => {
      if (route.request().method() !== "PUT") return route.fallback();
      if (!first) return route.fallback();
      first = false;
      if (how === "500") return route.fulfill({ status: 500, body: "{}" });
      send(
        store,
        "PUT",
        new URL(route.request().url()).pathname,
        JSON.parse(route.request().postData() ?? "{}"),
      );
      return route.abort();
    });
    await finishSimulated(page);
    await expect(page.getByText(NOT_SAVED)).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByText("Just finished")).toBeVisible();
    const rides = send(store, "GET", "/api/records-rides");
    expect(rides).toMatchObject({ json: { rides: [{}] } });
  });
}

test("2104-S4 no answer in 15 seconds says it isn't saved and Go to Calendar opens the Calendar", async ({
  page,
}) => {
  await fakeAccount(page);
  await page.route("**/api/records-rides", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await new Promise(() => undefined);
  });
  await finishSimulated(page);
  await expect(page.getByText("Saving your ride…")).toBeVisible();
  await page.clock.fastForward("00:16");
  await expect(page.getByText(NOT_SAVED)).toBeVisible();
  await page.getByRole("button", { name: "Go to Calendar" }).click();
  await expect(page.getByText("Just finished")).toBeVisible();
});

test("2104-S4 a Calendar that can't load says Ride saved, and Try again opens it", async ({
  page,
}) => {
  await fakeAccount(page);
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => {
    release = r;
  });
  let down = true;
  await page.route("**/api/calendar**", async (route) => {
    if (!down) return route.fallback();
    await held;
    return route.fulfill({ status: 503, body: "{}" });
  });
  await finishSimulated(page);
  await page.clock.fastForward("00:01");
  release();
  await expect(
    page.getByText("Ride saved. The Calendar can't load right now."),
  ).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Just finished")).toBeVisible();
});

const rideRow = (id: string, name: string, startedAt: number) => ({
  id,
  startedAt,
  durationSeconds: 1800,
  load: 40,
  source: "power",
  name,
  lines: ["{}"],
});

const openingSetUp = async (page: import("@playwright/test").Page) => {
  const startedAt = Date.parse("2026-11-11T09:00:00Z");
  const store = await fakeAccount(page, {
    rides: [rideRow("a", "Alpha ride", startedAt)],
  });
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const card = page
    .locator(".calendar-day .card--select")
    .filter({ hasText: "Alpha ride" });
  await expect(card).toHaveCount(1);
  return { store, card, startedAt };
};

test("2109-S2 reopening the Calendar waits for the account's list, in Weeks and List", async ({
  page,
}) => {
  const { store, card, startedAt } = await openingSetUp(page);
  send(
    store,
    "PUT",
    "/api/records-rides",
    rideRow("b", "Bravo ride", startedAt + 60_000),
  );
  await page.getByRole("button", { name: "Workouts" }).first().click();
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/calendar**", async (route) => {
    await held;
    await route.fallback();
  });
  await page.getByRole("button", { name: "Calendar" }).first().click();
  await expect(page.getByText("Loading your Rides…")).toBeVisible();
  await expect(card).toHaveCount(0);
  await chooseCalendarView(page, "List");
  await expect(page.getByText("Loading your Rides…")).toBeVisible();
  await expect(page.getByText("Alpha ride")).toHaveCount(0);
  release();
  await expect(page.getByText("Alpha ride").first()).toBeVisible();
  await expect(page.getByText("Bravo ride").first()).toBeVisible();
});

test("2109-S3 a Calendar that can't load says so once, and Try again shows the list", async ({
  page,
}) => {
  const { card } = await openingSetUp(page);
  await page.getByRole("button", { name: "Workouts" }).first().click();
  await expect(page.getByRole("heading", { name: "Workouts" })).toBeVisible();
  let failing = true;
  let requests = 0;
  await page.route("**/api/calendar**", async (route) => {
    if (!failing) return route.fallback();
    requests += 1;
    return route.fulfill({ status: 503, body: "{}" });
  });
  await page.getByRole("button", { name: "Calendar" }).first().click();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "The Calendar can't load right now." });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: "Try again" })).toBeVisible();
  expect(requests).toBe(1);
  failing = false;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(card).toHaveCount(1);
});
