import { expect, test } from "@playwright/test";
import { fakeAccount, layoutFaults } from "./helpers";

const base = {
  durationSeconds: 1800,
  load: 40,
  source: "power",
  lines: ["{}"],
};

test("2192-S2 a phone day with a Ride shows only its cards, a day without keeps its line and menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.clock.install({ time: new Date("2026-11-02T12:00:00Z") });
  await fakeAccount(page, {
    rides: [
      {
        ...base,
        id: "seed",
        name: "Seed ride",
        startedAt: Date.parse("2026-11-01T10:00:00Z"),
      },
      {
        ...base,
        id: "second",
        name: "Second ride",
        startedAt: Date.parse("2026-11-01T14:00:00Z"),
      },
      {
        ...base,
        id: "early",
        name: "Early ride",
        startedAt: Date.parse("2026-10-30T10:00:00Z"),
      },
    ],
  });
  await page.goto("/calendar");
  const [l1, l2] = await page.evaluate(() =>
    [new Date(2026, 10, 1), new Date(2026, 10, 2)].map((d) =>
      d.toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    ),
  );
  for (const n of ["Seed ride", "Second ride", "Early ride"])
    await expect(
      page.getByRole("button", { name: `Actions for ${n}` }),
    ).toBeVisible();
  await expect(page.locator(".calendar-day:has(.ride-menu-host)")).toHaveCount(
    2,
  );
  await expect(
    page.locator(".calendar-day:has(.ride-menu-host) .calendar-day-head"),
  ).toHaveCount(0);
  await expect(
    page.locator(`summary[aria-label="Menu for ${l1}"]`),
  ).toHaveCount(0);
  await expect(
    page.locator(".ride-card-when").filter({ hasText: l1 }),
  ).toHaveCount(0);
  await expect(page.locator(".ride-card-when")).toHaveCount(3);
  const summary = page
    .locator("summary", { hasText: "⋯" })
    .and(page.getByLabel(`Menu for ${l2}`));
  await expect(summary).toBeVisible();
  await summary.click();
  const menu = page.locator("details.day-menu").filter({ has: summary });
  await expect(
    menu.getByRole("button", { name: `Plan a Workout on ${l2}` }),
  ).toBeVisible();
  await expect(
    menu.getByRole("button", { name: "Import a FIT file" }),
  ).toBeVisible();
  await expect(
    menu.getByRole("button", { name: "Sync this day" }),
  ).toBeVisible();
  expect(await layoutFaults(page)).toEqual([]);
});
