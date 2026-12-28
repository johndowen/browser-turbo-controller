import { expect, test } from "@playwright/test";
import { fakeAccount, layoutFaults, mainMenu } from "./helpers";

for (const [width, name] of [
  [390, "phone"],
  [1280, "desktop"],
] as const) {
  test(`2163-S2 the Calendar's More actions menu at ${String(width)}px (${name})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await fakeAccount(page);
    await page.goto("/");
    await mainMenu(page)
      .getByRole("button", { name: "Calendar", exact: true })
      .click();
    const summary = page.locator(
      'header.screen-header summary[aria-label="More actions"]',
    );
    await expect(summary).toBeVisible();
    const box = await summary.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    const panel = page.locator(".calendar-menu__panel");
    await expect(panel).not.toBeVisible();
    await expect(
      page.getByRole("group", { name: "Calendar view" }),
    ).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Sync", exact: true }),
    ).toBeHidden();

    await summary.click();
    const sync = panel.getByRole("button", { name: "Sync", exact: true });
    const plan = panel.getByRole("button", {
      name: "Plan a Workout",
      exact: true,
    });
    const view = panel.getByRole("group", { name: "Calendar view" });
    for (const el of [sync, plan, view]) {
      await expect(el).toBeVisible();
      const b = await el.boundingBox();
      expect((b?.x ?? -1) + (b?.width ?? 0)).toBeLessThanOrEqual(width);
      expect(b?.x ?? -1).toBeGreaterThanOrEqual(0);
    }
    for (const b of await panel.getByRole("button").all()) {
      expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    await expect(view.getByText("Weeks")).toBeVisible();
    expect(await layoutFaults(page)).toEqual([]);

    await view.getByRole("button", { name: "List" }).click();
    await expect(panel).not.toBeVisible();
    await expect(page.locator(".history")).toBeVisible();

    await summary.click();
    await expect(panel).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).not.toBeVisible();
    await expect(summary).toBeFocused();

    await summary.click();
    await panel
      .getByRole("button", { name: "Plan a Workout", exact: true })
      .click();
    await expect(panel).not.toBeVisible();
    await expect(page.locator(".plan-calendar__toggle")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
}
