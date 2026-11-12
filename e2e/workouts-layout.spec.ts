import { expect, type Page, test } from "@playwright/test";
import { completeSetup, mainMenu, openBlankWorkout } from "./helpers";

async function setTheme(page: Page, theme: "Dark" | "Light") {
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const radio = page.getByRole("radio", { name: theme, exact: true });
  if (!(await radio.isVisible()))
    await page.locator("summary", { hasText: "Appearance" }).click();
  await radio.click();
  await mainMenu(page).getByRole("button", { name: "Workouts" }).click();
}

const noSidewaysScroll = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );

// Controls inside `root` stay inside the screen and do not cut off their text.
async function controlFaults(page: Page, selector: string) {
  const width = page.viewportSize()?.width ?? 0;
  return page
    .locator(selector)
    .first()
    .evaluate((root, vw) => {
      const out: string[] = [];
      for (const c of root.querySelectorAll("button, input, select")) {
        if (c instanceof HTMLElement && c.hidden) continue;
        const r = c.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        const n = c.getAttribute("aria-label") ?? c.textContent ?? c.tagName;
        if (r.left < -1 || r.right > vw + 1) out.push(`${n} outside screen`);
        if (c instanceof HTMLElement && c.scrollWidth > c.clientWidth + 1)
          out.push(`${n} cuts off its content`);
      }
      return out;
    }, width);
}

for (const theme of ["Dark", "Light"] as const) {
  test.describe(`Workouts layout in ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await completeSetup(page);
      await setTheme(page, theme);
    });

    test("filters are visible and clickable, with no sideways scroll", async ({
      page,
    }) => {
      expect(await noSidewaysScroll(page)).toBe(true);
      const search = page.getByRole("searchbox", {
        name: "Search Workouts by name",
      });
      const controls = [
        search,
        ...["Zone", "Duration", "Source"].map((g) =>
          page.getByRole("group", { name: g, exact: true }),
        ),
      ];
      for (const c of controls) {
        await expect(c).toBeVisible();
        await c.scrollIntoViewIfNeeded();
      }
      expect(await controlFaults(page, ".wk-controls")).toEqual([]);
      expect(
        await page.locator(".wk-controls--filters").evaluate((el) => ({
          over: el.scrollWidth > el.clientWidth + 1,
        })),
      ).toEqual({ over: false });
      // Every chip and the search take a click.
      for (const g of ["Zone", "Duration", "Source"]) {
        const buttons = page
          .getByRole("group", { name: g, exact: true })
          .getByRole("button");
        for (const b of await buttons.all()) {
          await b.scrollIntoViewIfNeeded();
          await expect(b).toBeVisible();
          if (await b.isEnabled()) await b.click({ trial: true });
        }
      }
      await search.click({ trial: true });
      await search.fill("Recovery");
      await expect(search).toHaveValue("Recovery");
    });

    test("cards in a row are equally tall and their graph spans the card", async ({
      page,
    }) => {
      const cards = page.locator(".wk-grid > li");
      expect(await cards.count()).toBeGreaterThan(2);
      const facts = await cards.evaluateAll((lis) =>
        lis.map((li) => {
          const card = (li.firstElementChild ?? li) as HTMLElement;
          const cr = card.getBoundingClientRect();
          const g = li.querySelector(".wk-graph")?.getBoundingClientRect();
          const t = li.querySelector("strong")?.getBoundingClientRect();
          const cs = getComputedStyle(card);
          const innerL = cr.left + Number.parseFloat(cs.paddingLeft);
          const innerR = cr.right - Number.parseFloat(cs.paddingRight);
          return {
            top: Math.round(cr.top + window.scrollY),
            height: cr.height,
            graphLeft: g?.left ?? -1,
            graphRight: g?.right ?? -1,
            textLeft: t?.left ?? -2,
            innerL,
            innerR,
          };
        }),
      );
      const rows = new Map<number, number[]>();
      for (const f of facts)
        rows.set(f.top, [...(rows.get(f.top) ?? []), f.height]);
      for (const heights of rows.values())
        for (const h of heights)
          expect(Math.abs(h - (heights[0] ?? h))).toBeLessThan(1);
      for (const f of facts) {
        expect(Math.abs(f.graphLeft - f.innerL)).toBeLessThan(2);
        expect(Math.abs(f.graphRight - f.innerR)).toBeLessThan(2);
        expect(Math.abs(f.textLeft - f.graphLeft)).toBeLessThan(2);
      }
      expect(await noSidewaysScroll(page)).toBe(true);
    });

    test("the filtered empty state clears back to the full list", async ({
      page,
    }) => {
      const names = page.locator(".wk-grid strong");
      await expect(names.first()).toBeVisible();
      const full = await names.count();
      await page
        .getByRole("group", { name: "Zone", exact: true })
        .getByRole("button", { name: "Tempo", exact: true })
        .click();
      await page
        .getByRole("group", { name: "Duration", exact: true })
        .getByRole("button", { name: "Over 90", exact: true })
        .click();
      const clear = page.getByRole("button", { name: "Clear filters" });
      await expect(clear).toBeVisible();
      expect(await controlFaults(page, ".wk-controls")).toEqual([]);
      const box = await clear.boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(
        page.viewportSize()?.width ?? 0,
      );
      expect(await noSidewaysScroll(page)).toBe(true);
      await clear.click();
      await expect(clear).toHaveCount(0);
      await expect(names).toHaveCount(full);
    });

    test("the Library and New Workout fit the width", async ({ page }) => {
      await openBlankWorkout(page);
      const library = page.getByRole("navigation", { name: "Workout Library" });
      await expect(library).toBeVisible();
      for (const name of ["New", "Import…"]) {
        const b = library.getByRole("button", { name, exact: true });
        await expect(b).toBeVisible();
        await expect(b).toBeEnabled();
      }
      expect(await noSidewaysScroll(page)).toBe(true);
      expect(await controlFaults(page, ".wk-layout")).toEqual([]);
      await expect(
        page.getByRole("textbox", { name: "Name", exact: true }),
      ).toBeVisible();
    });
  });
}

test("at 900px the Library buttons are unclipped and a Workout opens and returns", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "wide-tablet", "900px project only");
  await completeSetup(page);
  await openBlankWorkout(page);
  const library = page.getByRole("navigation", { name: "Workout Library" });
  for (const name of ["Back to Workouts", "New", "Import…"]) {
    const b = library.getByRole("button", { name, exact: true });
    await expect(b).toBeVisible();
    expect(await b.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
      true,
    );
  }
  expect(await controlFaults(page, ".wk-layout")).toEqual([]);
  await library
    .getByRole("button", { name: "Back to Workouts", exact: true })
    .click();
  // The blank draft counts as unsaved, so the app asks before leaving it.
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await page.locator(".wk-grid").getByRole("button").first().click();
  const detail = page.getByRole("region", { name: "Workout detail" });
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: "Back to Workouts" }).click();
  await expect(page.locator(".wk-grid")).toBeVisible();
});
