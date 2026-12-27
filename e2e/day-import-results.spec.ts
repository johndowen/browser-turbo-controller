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

const setUp = async (page: Page) => {
  await fakeAccount(page, {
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
