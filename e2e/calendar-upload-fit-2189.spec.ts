import { expect, type Page, test } from "@playwright/test";
import { fitFile, START } from "./fitFixture";
import { fakeAccount, layoutFaults } from "./helpers";

const seed = {
  id: "seed",
  startedAt: Date.parse("2026-11-01T06:00:00Z"),
  durationSeconds: 1800,
  load: 40,
  source: "power",
  name: "Seed ride",
  lines: ["{}"],
};
const dayOf = (page: Page, y: number, m: number, d: number) =>
  page.evaluate(
    ({ yy, mm, dd }) =>
      new Date(yy, mm, dd).toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    { yy: y, mm: m, dd: d },
  );
const hosts = async (page: Page, y: number, m: number, d: number) =>
  page
    .locator(".calendar-day")
    .filter({
      has: page
        .locator(".calendar-day-name")
        .getByText(await dayOf(page, y, m, d), { exact: true }),
    })
    .locator(".ride-menu-host");

const open = async (page: Page, width: number) => {
  await page.setViewportSize({ width, height: 800 });
  await fakeAccount(page, { rides: [seed] });
  await page.clock.install({ time: new Date("2026-11-01T12:00:00Z") });
  await page.goto("/calendar");
  await page.locator("header.screen-header").getByLabel("More actions").click();
};
const list = (page: Page) =>
  page.getByRole("list", { name: "Import results for FIT files" });

for (const width of [390, 1280]) {
  test(`2189-S2 Upload FIT files… in the More actions menu at ${String(width)}px`, async ({
    page,
  }) => {
    await open(page, width);
    const panel = page.locator(".calendar-menu__panel");
    const btn = panel.getByRole("button", { name: "Upload FIT files…" });
    await expect(btn).toBeVisible();
    expect((await btn.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await panel.locator('input[type="file"][accept=".fit"]').setInputFiles([
      {
        name: "first.fit",
        mimeType: "application/octet-stream",
        buffer: fitFile(4601, 60),
      },
      {
        name: "second.fit",
        mimeType: "application/octet-stream",
        buffer: fitFile(4602, 60, START - 3 * 86400),
      },
    ]);
    await expect(panel).not.toBeVisible();
    const items = list(page).locator("li");
    await expect(items).toHaveText([
      "first.fit: Imported",
      "second.fit: Imported",
    ]);
    await expect(page.locator(".calendar-day").locator(list(page))).toHaveCount(
      0,
    );
    await expect(await hosts(page, 2026, 9, 29)).toHaveCount(1);
    const nov1 = await hosts(page, 2026, 10, 1);
    await expect(nov1).toHaveCount(2);
    await expect(nov1.filter({ hasText: "Seed ride" })).toHaveCount(1);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator('input[type="date"]')).toHaveCount(0);
    expect(await layoutFaults(page)).toEqual([]);
  });
}

test("2189-S3 a second upload replaces the earlier results", async ({
  page,
}) => {
  await open(page, 390);
  const input = page.locator(
    '.calendar-menu__panel input[type="file"][accept=".fit"]',
  );
  const type = "application/octet-stream";
  await input.setInputFiles([
    { name: "first.fit", mimeType: type, buffer: fitFile(4601, 60) },
    {
      name: "second.fit",
      mimeType: type,
      buffer: fitFile(4602, 60, START - 3 * 86400),
    },
  ]);
  await expect(list(page).locator("li")).toHaveCount(2);
  await page.locator("header.screen-header").getByLabel("More actions").click();
  await input.setInputFiles([
    { name: "first.fit", mimeType: type, buffer: fitFile(4601, 60) },
    {
      name: "broken.fit",
      mimeType: type,
      buffer: Buffer.from("not a fit file"),
    },
  ]);
  const items = list(page).locator("li");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toHaveText(/^first\.fit: Skipped\./);
  await expect(items.nth(1)).toHaveText(/^broken\.fit: Failed\./);
  await expect(items.nth(0)).not.toHaveAttribute("role", "alert");
  await expect(items.nth(1)).toHaveAttribute("role", "alert");
  await expect(await hosts(page, 2026, 9, 29)).toHaveCount(1);
});
