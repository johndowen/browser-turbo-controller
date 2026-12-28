import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  fakeAccount,
  layoutFaults,
  mainMenu,
  saveWorkout,
} from "./helpers";

async function setTheme(page: Page, theme: "Dark" | "Light") {
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const radio = page.getByRole("radio", { name: theme, exact: true });
  if (!(await radio.isVisible()))
    await page.locator("summary", { hasText: "Appearance" }).click();
  await radio.click();
}

const goTo = (page: Page, screen: string) =>
  mainMenu(page).getByRole("button", { name: screen, exact: true }).click();

const fits = async (page: Page, what: string) =>
  expect(await layoutFaults(page), what).toEqual([]);

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function openSettings(page: Page) {
  await goTo(page, "Settings");
  for (const summary of await page.locator("details.section > summary").all()) {
    if (!(await summary.evaluate((s) => s.parentElement?.hasAttribute("open"))))
      await summary.click();
  }
}

for (const theme of ["Dark", "Light"] as const) {
  test.describe(`Remaining screens in ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
      await fakeAccount(page);
      await completeSetup(page);
      await setTheme(page, theme);
      await goTo(page, "Workouts");
    });

    test("Workouts: Browse, Mine and a Workout's detail fit", async ({
      page,
    }) => {
      await goTo(page, "Workouts");
      await button(page, "Starter").click();
      await fits(page, "Browse");
      await saveWorkout(page, "Layout hour", "-60m 60%");
      await button(page, "Back to Workouts").click();
      await button(page, "Mine").click();
      await fits(page, "Mine");
      await page
        .locator(".wk-grid")
        .getByRole("button")
        .filter({ hasText: "Layout hour" })
        .click();
      await expect(
        page.getByRole("region", { name: "Workout detail" }),
      ).toBeVisible();
      await fits(page, "Workout detail");
    });

    test("Text builder: the start-point choice fits, and the graph stays on screen while typing", async ({
      page,
    }) => {
      await goTo(page, "Workouts");
      await button(page, "New Workout").click();
      await fits(page, "start-point choice");
      await button(page, "Copy a Starter Workout").click();
      await fits(page, "Starter Workouts choice");
      await button(page, "Back").click();
      await button(page, "Use a Pattern").click();
      await fits(page, "Patterns choice");
      await button(page, "Back").click();
      await button(page, "Blank").click();
      await button(page, "Text").click();
      const editor = page.getByRole("textbox", { name: "Workout notation" });
      await editor.fill("-10m 60%\n-5m 90%");
      await editor.focus();
      await fits(page, "Text builder");
      const graph = page.getByRole("img", { name: "Workout graph" });
      await expect(graph).toBeVisible();
      if ((page.viewportSize()?.width ?? 1280) <= 480) {
        await editor.press("End");
        await expect(graph).toBeInViewport();
      }
    });

    test("Settings: every section open fits", async ({ page }) => {
      await openSettings(page);
      await fits(page, "Settings sections open");
    });

    test("no screen shows a Help control or a hint", async ({ page }) => {
      for (const screen of ["Workouts", "Calendar", "Fitness", "Settings"]) {
        await goTo(page, screen);
        await expect(page.getByRole("button", { name: /help/i })).toHaveCount(
          0,
        );
        await expect(page.getByRole("button", { name: "Got it" })).toHaveCount(
          0,
        );
        await expect(page.getByRole("note")).toHaveCount(0);
        await fits(page, `${screen} without Help`);
      }
    });
  });
}
