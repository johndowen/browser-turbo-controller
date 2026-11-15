import { expect, type Page } from "@playwright/test";

export async function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const root = document.documentElement;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}"`;
    const insideScroller = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const x = getComputedStyle(p).overflowX;
        if (x === "auto" || x === "scroll") return true;
      }
      return false;
    };

    if (root.scrollWidth > root.clientWidth) {
      faults.push(
        `the page scrolls sideways (${root.scrollWidth}px of ${root.clientWidth}px)`,
      );
    }
    const controls = document.querySelectorAll(
      "button, a[href], input, select, textarea, [role='button']",
    );
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width === 0 || box.height === 0) continue;
      if (style.visibility === "hidden" || insideScroller(el)) continue;
      if (box.left < -1 || box.right > root.clientWidth + 1) {
        faults.push(
          `${name(el)} reaches outside the screen (${Math.round(box.left)} to ${Math.round(box.right)} of ${root.clientWidth}px)`,
        );
      }
      const clips = style.overflowX === "hidden" || style.overflowX === "clip";
      if (
        clips &&
        style.textOverflow !== "ellipsis" &&
        el.scrollWidth > el.clientWidth + 1
      ) {
        faults.push(`${name(el)} cuts its text off`);
      }
    }
    return faults;
  });
}

export const mainMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Main", exact: true });

export const SETUP_DONE_STATE = "e2e/.state/setup-done.json";

export const FRESH_STATE = { cookies: [], origins: [] };

export async function completeSetup(
  page: Page,
  ftp: string | null = "200",
  options: { fresh?: boolean } = {},
) {
  await page.goto("/");
  if (!options.fresh && ftp === "200") {
    const setUp = await mainMenu(page)
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
    if (setUp) return;
  }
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
  await expect(page.locator(".sidebar-item:not(:disabled)")).toHaveCount(0);
  await expect(page.locator(".bottom-menu")).toHaveCount(0);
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
    page.getByRole("region", { name: "Ride controls", exact: true }),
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
