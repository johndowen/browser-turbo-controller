import { expect, test } from "@playwright/test";
import { completeSetup, fakeAccount, mainMenu } from "./helpers";

const idle = await import("./idleRequests").catch(() => undefined);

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
