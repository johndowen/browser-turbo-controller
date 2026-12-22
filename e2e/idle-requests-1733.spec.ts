import { expect, test } from "@playwright/test";
import { completeSetup, fakeAccount, mainMenu } from "./helpers";

const idle = await import("./idleRequests").catch(() => undefined);

test("1733-S1 apiRequestCounts counts API paths and repeatedRequests names repeats", () => {
  const base = "http://127.0.0.1:4174";
  const counts = idle?.apiRequestCounts([
    `${base}/api/fitness`,
    `${base}/api/records-rides?bests=1`,
    `${base}/api/records-rides?bests=1`,
    `${base}/assets/app.js`,
    `${base}/api/records-plans`,
  ]);
  expect(counts).toEqual({
    "/api/fitness": 1,
    "/api/records-rides?bests=1": 2,
    "/api/records-plans": 1,
  });
  expect(idle?.repeatedRequests(counts ?? {})).toEqual([
    "/api/records-rides?bests=1 asked 2 times",
  ]);
  expect(idle?.repeatedRequests({ "/api/fitness": 1 })).toEqual([]);
});

for (const screen of [
  "Calendar",
  "Workouts",
  "Fitness",
  "Devices",
  "Settings",
]) {
  test(`1733-S2 ${screen} asks each answer at most once in 60 idle seconds`, async ({
    page,
  }) => {
    await fakeAccount(page);
    await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
    await completeSetup(page);
    const urls: string[] = [];
    page.on("request", (request) => urls.push(request.url()));
    await mainMenu(page)
      .getByRole("button", { name: screen, exact: true })
      .click();
    await page.clock.runFor(60_000);
    expect(idle?.repeatedRequests(idle.apiRequestCounts(urls))).toEqual([]);
  });
}
