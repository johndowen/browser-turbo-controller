import { expect, type Page } from "@playwright/test";

export const mainMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Main", exact: true });

// Every test starts with a fresh BrowserContext. Set up through the UI so these
// journeys exercise the real IndexedDB Library, rather than a seeded fake.
export async function completeSetup(page: Page, ftp: string | null = "200") {
  await page.goto("/");
  await page.getByRole("button", { name: "Set me up", exact: true }).click();
  const setup = page.getByRole("region", { name: "First-run setup" });
  await expect(setup).toBeVisible();
  if (ftp === null) {
    await setup.getByRole("button", { name: "Skip everything" }).click();
  } else {
    await setup.getByRole("spinbutton", { name: "FTP" }).fill(ftp);
    await setup.getByRole("button", { name: "Next", exact: true }).click();
    for (let step = 0; step < 3; step++) {
      await setup.getByRole("button", { name: "Skip", exact: true }).click();
    }
  }
  await expect(setup).toHaveCount(0);
  await expect(mainMenu(page)).toBeVisible();
}

export async function openBlankWorkout(page: Page) {
  await page.getByRole("button", { name: "New Workout", exact: true }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
}

export async function reopenWorkout(page: Page, name: string) {
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await page
    .locator(".wk-grid")
    .getByRole("button")
    .filter({ hasText: name })
    .click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
}

export async function saveWorkout(page: Page, name: string, text: string) {
  if (
    !(await page
      .getByRole("textbox", { name: "Name", exact: true })
      .isVisible())
  )
    await openBlankWorkout(page);
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("textbox", { name: "Workout notation" }).fill(text);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".wk-status")).toHaveText("Saved");
}

export async function openSimulatedRide(page: Page) {
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await expect(mainMenu(page)).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start Ride", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      "Connect a Turbo on the Devices tab or use the simulated Turbo to start.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Use simulated Turbo" }).click();
  await expect(
    page.getByRole("button", { name: "Use simulated Turbo" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Ride controls", exact: true }),
  ).toBeVisible();
}

export const simulator = (page: Page) =>
  page
    .locator("details")
    .filter({ has: page.locator("summary", { hasText: "Simulator" }) });
export const rideStatus = (page: Page) => page.locator(".ride-status");
export const rideTile = (page: Page, label: string) =>
  page.locator(".ride-pill").filter({
    has: page.locator(".ride-pill-label", {
      hasText: new RegExp(`^${label}$`),
    }),
  });
