import { expect, test } from "@playwright/test";
import {
  completeSetup,
  fakeAccount,
  layoutFaults,
  mainMenu,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

test("the Fitness tab shows the best power card with a Ride and a link to it", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  await expect(page.getByText("Best power")).toHaveCount(0);

  await mainMenu(page).getByRole("button", { name: "Workouts" }).click();
  await saveWorkout(page, "Short ride", "-10m 60%");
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
  await expect(page.getByText("Just finished")).toBeVisible();

  await page.route("**/api/fitness", (route) =>
    route.fulfill({
      json: {
        days: [
          { date: "2026-11-11", load: 10, fitness: 1, fatigue: 2, form: -1 },
        ],
      },
    }),
  );
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
  const card = page.locator(".fitness-bests");
  await expect(card).toContainText("5 seconds");
  await expect(card).toContainText("No 20 minute best yet");
  expect(await layoutFaults(page), "Fitness with best power").toEqual([]);
  const geo = await page.evaluate(() => {
    const panel = document.querySelector(".fitness-bests-panel");
    if (!panel) throw new Error("no panel");
    const rows = Array.from(panel.querySelectorAll(".fitness-bests > div"));
    const lefts = (c: string) =>
      rows
        .filter((r) => r.querySelector(`.fitness-bests-${c}`))
        .map((r) =>
          Math.round(
            r.querySelector(`.fitness-bests-${c}`)?.getBoundingClientRect()
              .left ?? -1,
          ),
        );
    const pr = panel.getBoundingClientRect();
    return {
      watts: lefts("watts"),
      date: lefts("date"),
      top: (rows[0]?.getBoundingClientRect().top ?? 9999) - pr.top,
      bottom:
        pr.bottom -
        (rows[rows.length - 1]?.getBoundingClientRect().bottom ?? 0),
    };
  });
  expect(new Set(geo.watts).size, "watts column aligned").toBe(1);
  expect(new Set(geo.date).size, "date column aligned").toBe(1);
  expect(geo.top, "band above rows").toBeLessThan(80);
  expect(geo.bottom, "band below rows").toBeLessThan(48);
  await card.getByRole("button").first().click();
  await expect(page.getByRole("button", { name: /Back/ })).toBeVisible();
});
