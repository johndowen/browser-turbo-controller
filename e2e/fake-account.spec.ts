import { expect, test } from "@playwright/test";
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
