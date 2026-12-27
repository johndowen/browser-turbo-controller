import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  FRESH_STATE,
  fakeAccount,
  layoutFaults,
  mainMenu,
} from "./helpers";

test.use({ storageState: FRESH_STATE });
test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

async function openCalendar(
  page: Page,
  ftp: string | null,
  requests: string[],
  options: { fresh?: boolean } = { fresh: true },
) {
  await page.route("https://intervals.icu/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  await completeSetup(page, ftp, options);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.locator("summary", { hasText: "Connections" }).click();
  await page.getByRole("textbox", { name: /athlete ID/ }).fill("i12345");
  await page.getByLabel("API key").fill("secret");
  await page.getByRole("button", { name: "Save intervals.icu" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
}

const syncButton = (page: Page) =>
  page.getByRole("button", { name: "Sync from intervals.icu" });
const windowOf = (page: Page) =>
  page.getByRole("dialog", { name: "No FTP set" });

test("with no FTP, Sync asks first and cancelling imports nothing", async ({
  page,
}) => {
  const requests: string[] = [];
  await openCalendar(page, null, requests);
  await syncButton(page).click();
  const dialog = windowOf(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("heart rate");
  expect(await layoutFaults(page), "No FTP set window").toEqual([]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("with no FTP, the window works by keyboard and Escape cancels", async ({
  page,
}) => {
  const requests: string[] = [];
  await openCalendar(page, null, requests);
  await syncButton(page).focus();
  await page.keyboard.press("Enter");
  const dialog = windowOf(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("with no FTP, choosing to set an FTP imports nothing and opens Settings", async ({
  page,
}) => {
  const requests: string[] = [];
  await openCalendar(page, null, requests);
  await syncButton(page).click();
  await windowOf(page)
    .getByRole("button", { name: "Set my FTP first" })
    .click();
  await expect(windowOf(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  expect(requests).toEqual([]);
});

test("with no FTP, confirming runs the import", async ({ page }) => {
  const requests: string[] = [];
  await openCalendar(page, null, requests);
  await syncButton(page).click();
  await windowOf(page)
    .getByRole("button", { name: "I do not know my FTP" })
    .click();
  await expect(windowOf(page)).toHaveCount(0);
  await expect(page.getByText("Sync complete")).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
});

test("with an FTP set, Sync runs with no window", async ({ page }) => {
  const requests: string[] = [];
  await fakeAccount(page, { settings: { ftp: 200 } });
  await openCalendar(page, "200", requests, { fresh: false });
  await syncButton(page).click();
  await expect(page.getByText("Sync complete")).toBeVisible();
  await expect(windowOf(page)).toHaveCount(0);
});

test("2115-S2 the day menu stays open after the no-FTP question and lists the results", async ({
  page,
}) => {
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
  const requests: string[] = [];
  await openCalendar(page, null, requests);
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  const day = page
    .locator(".calendar-day")
    .filter({ has: page.getByText("Seed ride") });
  const summary = day.locator('summary[aria-label^="Menu for "]');
  const label = (await summary.getAttribute("aria-label"))?.slice(9) ?? "";
  await summary.click();
  await day.getByRole("button", { name: "Sync this day" }).click();
  await windowOf(page)
    .getByRole("button", { name: "I do not know my FTP" })
    .click();
  await expect(windowOf(page)).toHaveCount(0);
  await expect(day.locator("details.day-menu")).toHaveAttribute("open", "");
  await expect(
    day.getByRole("list", { name: `Sync results for ${label}` }),
  ).toBeVisible();
});
