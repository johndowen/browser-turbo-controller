import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  layoutFaults,
  mainMenu,
  openSimulatedRide,
  rideStatus,
  saveWorkout,
  simulator,
} from "./helpers";

// Workouts (Browse, Mine, detail, Text builder), Calendar, Settings, Help and
// the first-use hints, at every width and in both themes (#242, spec #141).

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

    test("Calendar: Weeks and List, compact heading, Plan ahead collapsed then open", async ({
      page,
    }) => {
      await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
      await saveWorkout(page, "Short ride", "-10m 60%");
      await openSimulatedRide(page);
      await simulator(page).locator("summary").click();
      await simulator(page)
        .getByRole("button", { name: "Start pedalling", exact: true })
        .click();
      await page.clock.runFor(250);
      await page.clock.fastForward("10:00");
      await button(page, "Finish").click();
      await expect(rideStatus(page)).toHaveText("Finished");
      await button(page, "Back to Library").click();

      await goTo(page, "Calendar");
      const planAhead = page.getByRole("button", { name: "Plan ahead" });
      await expect(planAhead).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(".calendar-explainer")).toHaveCount(0);
      await expect(page.locator(".calendar-legend")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Help for Calendar" }),
      ).toBeVisible();
      await fits(page, "Calendar Weeks, Plan ahead collapsed");
      for (const day of ["Thu, Nov 12", "Fri, Nov 13", "Sat, Nov 14"]) {
        await page
          .locator(".calendar-day")
          .getByRole("button", { name: `Plan a Workout on ${day}` })
          .click();
        await page
          .getByRole("region", { name: "Choose a Workout" })
          .locator(".plan-choices button")
          .first()
          .click();
        await expect(page.getByRole("status")).toHaveText(`Planned for ${day}`);
      }
      await expect(planAhead).toHaveAttribute("aria-expanded", "true");
      await planAhead.focus();
      await page.keyboard.press("Enter");
      await expect(planAhead).toHaveAttribute("aria-expanded", "false");
      await page.keyboard.press("Enter");
      await expect(planAhead).toHaveAttribute("aria-expanded", "true");
      await fits(page, "Calendar Weeks");
      await button(page, "List").click();
      await expect(page.getByRole("table")).toContainText("Short ride");
      await fits(page, "Calendar List");
    });

    test("Settings: every section open fits", async ({ page }) => {
      await openSettings(page);
      await page.getByText("Backup, restore and delete").click();
      await fits(page, "Settings sections open");
    });

    test("Help fits and its links open the screen they name", async ({
      page,
    }) => {
      await goTo(page, "Settings");
      await button(page, "Help").click();
      await fits(page, "Help");
      const links = [
        ["Go to Workouts", "Workout Library"],
        ["Pick a Workout", "Workout Library"],
        ["Open Connections", "Connections"],
        ["Go to Calendar", "Calendar view"],
      ] as const;
      for (const [action, lands] of links) {
        if (!(await page.getByRole("region", { name: "Help" }).isVisible())) {
          await goTo(page, "Settings");
          await button(page, "Help").click();
        }
        await button(page, action).first().click();
        await expect(page.getByRole("region", { name: "Help" })).toHaveCount(0);
        if (lands === "Connections") {
          await expect(
            page.locator("details.section[open] h3", { hasText: lands }),
          ).toBeVisible();
        } else if (lands === "Calendar view") {
          await expect(page.getByRole("group", { name: lands })).toBeVisible();
        } else {
          await expect(page.getByRole("searchbox")).toBeVisible();
        }
      }
    });

    test("first-use hints fit, dismiss, stay dismissed after a reload, and come back with the question mark", async ({
      page,
    }) => {
      for (const screen of ["Workouts", "Calendar", "Fitness", "Settings"]) {
        await goTo(page, screen);
        const hint = page.getByRole("note").filter({ hasText: "Got it" });
        await expect(hint).toBeVisible();
        await fits(page, `${screen} hint`);
        await page
          .getByRole("button", { name: `Dismiss the hint for ${screen}` })
          .click();
        await expect(hint).toHaveCount(0);
        await page.reload();
        await goTo(page, screen);
        await expect(
          page.getByRole("button", { name: `Help for ${screen}` }),
        ).toBeVisible();
        await expect(hint).toHaveCount(0);
        await page.getByRole("button", { name: `Help for ${screen}` }).click();
        await expect(hint).toBeVisible();
        await fits(page, `${screen} hint, reopened`);
      }
    });
  });
}
