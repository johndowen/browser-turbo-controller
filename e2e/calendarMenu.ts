import type { Page } from "@playwright/test";

export const openCalendarMenu = async (page: Page) => {
  const panel = page.locator(".calendar-menu__panel");
  if (!(await panel.isVisible())) {
    await page
      .locator('header.screen-header summary[aria-label="More actions"]')
      .click();
  }
  return panel;
};

export const chooseCalendarView = async (
  page: Page,
  view: "Weeks" | "List",
) => {
  const panel = await openCalendarMenu(page);
  await panel.getByRole("button", { name: view, exact: true }).click();
};
