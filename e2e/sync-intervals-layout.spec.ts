import { expect, type Page, test } from "@playwright/test";
import { completeSetup, mainMenu } from "./helpers";

// The real intervals.icu service is never called: every request to it is
// answered here.

async function stubIntervals(page: Page, requests: string[]) {
  await page.route("https://intervals.icu/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
      headers: { "access-control-allow-origin": "*" },
    });
  });
}

async function openSyncForm(page: Page, requests: string[]) {
  await stubIntervals(page, requests);
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.locator("summary", { hasText: "Connections" }).click();
  await page.getByRole("textbox", { name: /athlete ID/ }).fill("i12345");
  await page.getByLabel("API key").fill("secret");
  await page.getByRole("button", { name: "Save intervals.icu" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  const form = page.getByRole("region", { name: "Sync from intervals.icu" });
  await expect(form).toBeVisible();
  return form;
}

async function setTheme(page: Page, theme: "Dark" | "Light") {
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const radio = page.getByRole("radio", { name: theme, exact: true });
  if (!(await radio.isVisible()))
    await page.locator("summary", { hasText: "Appearance" }).click();
  await radio.click();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
}

for (const theme of ["Dark", "Light"] as const) {
  test(`Sync from intervals.icu form fits the width and works by keyboard in ${theme}`, async ({
    page,
  }) => {
    const requests: string[] = [];
    const form = await openSyncForm(page, requests);
    await setTheme(page, theme);
    await form.scrollIntoViewIfNeeded();

    const sync = form.getByRole("button", { name: "Sync from intervals.icu" });
    const options = ["6 weeks", "This season", "Since start"];
    for (const name of options)
      await expect(form.getByRole("radio", { name })).toBeVisible();
    await expect(sync).toBeVisible();
    await expect(form.getByLabel("From")).toHaveCount(0);
    await expect(form.locator('input[type="date"]')).toHaveCount(0);

    const width = page.viewportSize()?.width ?? 0;
    const faults = await form.evaluate((el, vw) => {
      const out: string[] = [];
      const root = document.documentElement;
      if (root.scrollWidth > root.clientWidth)
        out.push("page scrolls sideways");
      const rects: { n: string; r: DOMRect }[] = [];
      for (const c of el.querySelectorAll("input, button")) {
        const r = c.getBoundingClientRect();
        const n = c.getAttribute("aria-label") ?? c.textContent ?? c.tagName;
        if (r.left < -1 || r.right > vw + 1) out.push(`${n} outside screen`);
        if (c instanceof HTMLElement && c.scrollWidth > c.clientWidth + 1)
          out.push(`${n} cuts off its content`);
        rects.push({ n, r });
      }
      for (const [i, a] of rects.entries())
        for (const b of rects.slice(i + 1)) {
          const overlap =
            a.r.left < b.r.right - 1 &&
            b.r.left < a.r.right - 1 &&
            a.r.top < b.r.bottom - 1 &&
            b.r.top < a.r.bottom - 1;
          if (overlap) out.push(`${a.n} overlaps ${b.n}`);
        }
      return out;
    }, width);
    expect(faults).toEqual([]);

    // One Tab stop for the option group, then the Sync button; arrows move
    // between options.
    const sixWeeks = form.getByRole("radio", { name: "6 weeks" });
    await expect(sixWeeks).toBeChecked();
    await expect(form.getByText(/large range/)).toHaveCount(0);
    await sixWeeks.focus();
    await page.keyboard.press("Tab");
    await expect(sync).toBeFocused();
    await sixWeeks.focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      form.getByRole("radio", { name: "This season" }),
    ).toBeChecked();
    await page.keyboard.press("ArrowRight");
    await expect(
      form.getByRole("radio", { name: "Since start" }),
    ).toBeChecked();
    // Options and Sync share one line in one card (wide screens).
    if (width >= 600) {
      const tops = await Promise.all(
        [sixWeeks, sync].map((l) =>
          l.evaluate((e) => e.getBoundingClientRect().top),
        ),
      );
      expect(Math.abs((tops[0] ?? 0) - (tops[1] ?? 0))).toBeLessThan(30);
    }
    await expect(form.getByText(/large range/)).toBeVisible();
    expect(
      await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);

    await sync.focus();
    await page.keyboard.press("Enter");
    await expect(form.getByRole("status")).toContainText("Sync complete");
    expect(requests.some((u) => u.includes("/activities"))).toBe(true);
  });
}
