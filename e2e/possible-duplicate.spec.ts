import { expect, test } from "@playwright/test";
import { chooseCalendarView } from "./calendarMenu";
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

test("two identical Rides on one day are both listed with a possible-duplicate note that fits the width", async ({
  page,
}) => {
  await completeSetup(page);
  const day = new Date(2026, 5, 10);
  const morning = new Date(day).setHours(8, 0, 0, 0);
  const evening = new Date(day).setHours(19, 0, 0, 0);
  const stored: [string, unknown[]][] = [
    ["dup-a", RIDE_LINES(morning)],
    ["dup-b", RIDE_LINES(evening)],
  ];
  await page.evaluate(async (rides: [string, unknown[]][]) => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const o = indexedDB.open("browser-turbo-controller");
      o.onsuccess = () => res(o.result);
      o.onerror = () => rej(o.error);
    });
    const tx = db.transaction("rideLines", "readwrite");
    const s = tx.objectStore("rideLines");
    for (const [id, lines] of rides)
      for (const [seq, l] of lines.entries())
        s.put({ ride: id, seq, line: JSON.stringify(l) });
    await new Promise((res) => {
      tx.oncomplete = res;
    });
  }, stored);
  await page.route("**/api/records-rides*", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 503, json: { error: "held" } })
      : route.fallback(),
  );
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await chooseCalendarView(page, "List");
  await expect(page.getByText(/Possible duplicate of/)).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Open" })).toHaveCount(2);
  expect(await layoutFaults(page), "Ride list with possible duplicate").toEqual(
    [],
  );
});
