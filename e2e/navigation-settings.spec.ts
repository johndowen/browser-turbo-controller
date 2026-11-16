import { expect, test } from "@playwright/test";
import { completeSetup, FRESH_STATE, mainMenu } from "./helpers";

test.describe("first-run setup", () => {
  test.use({ storageState: FRESH_STATE });

  test("setup persists the Rider profile and only runs on first use", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(mainMenu(page)).toBeVisible();
    await page.getByRole("button", { name: "Set me up", exact: true }).click();
    const setup = page.getByRole("region", { name: "First-run setup" });
    await expect(setup).toContainText("Step 1 of 4");
    await expect(setup.getByRole("spinbutton", { name: "FTP" })).toBeFocused();
    await setup.getByRole("spinbutton", { name: "FTP" }).fill("250");
    await setup.getByRole("button", { name: "Next", exact: true }).click();
    await setup.getByRole("spinbutton", { name: "Weight" }).fill("75");
    await setup.getByRole("button", { name: "Next", exact: true }).click();
    await setup.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(setup).toContainText("Step 4 of 4");
    await setup.getByRole("button", { name: "Finish", exact: true }).click();
    await expect(setup).toHaveCount(0);
    await expect(mainMenu(page)).toBeVisible();
    await page.reload();
    await expect(mainMenu(page)).toBeVisible();
    await expect(setup).toHaveCount(0);
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("spinbutton", { name: "FTP" })).toHaveValue(
      "250",
    );
    await expect(page.getByRole("spinbutton", { name: "Weight" })).toHaveValue(
      "75",
    );
    for (const name of ["Profile", "Appearance", "Connections", "Data"]) {
      await expect(page.locator("summary", { hasText: name })).toBeVisible();
    }
  });
});

test("menu buttons navigate with keyboard, mark the current screen and show a focus ring", async ({
  page,
}) => {
  await completeSetup(page);
  const menu = mainMenu(page);
  const sidebar = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(menu.getByRole("button")).toHaveText(
    sidebar
      ? ["Workouts", "Calendar", "Fitness", "Devices", "Settings"]
      : ["Workouts", "Calendar", "Fitness", "Devices", "Settings"],
  );
  if (sidebar) await expect(page.locator(".sidebar")).toBeVisible();
  else await expect(page.locator(".sidebar")).toBeHidden();
  await menu.getByRole("button", { name: "Workouts" }).focus();
  for (const [label, heading] of [
    ["Calendar", "Calendar"],
    ["Fitness", "Fitness"],
    ["Devices", "Devices"],
    ["Settings", "Settings"],
  ]) {
    await page.keyboard.press("Tab");
    const button = menu.getByRole("button", { name: label, exact: true });
    await expect(button).toBeFocused();
    await expect(button).toHaveCSS("outline-width", "4px");
    await expect(button).toHaveCSS("outline-style", "solid");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    await expect(menu.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(button).toHaveAttribute("aria-current", "page");
  }
  await page.keyboard.press("Shift+Tab");
  await expect(menu.getByRole("button", { name: "Devices" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("heading", { name: "Devices", exact: true }),
  ).toBeVisible();
});

test("theme choice persists and System follows device changes until a fixed choice replaces it", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.locator("summary", { hasText: "Appearance" }).click();
  const root = page.locator("html");
  const meta = page.locator('meta[name="theme-color"]');
  await page.getByRole("radio", { name: "Light", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  const lightColour = await root.evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--color-bg").trim(),
  );
  await expect(meta).toHaveAttribute("content", lightColour);
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.locator("summary", { hasText: "Appearance" }).click();
  await expect(
    page.getByRole("radio", { name: "Light", exact: true }),
  ).toBeChecked();
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.getByRole("radio", { name: "System", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(meta).toHaveAttribute("content", lightColour);
  await page.getByRole("radio", { name: "Dark", exact: true }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "dark");
});

test("screen changes reset scroll and Settings controls clear the floating menu", async ({
  page,
}) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.locator("summary", { hasText: /^Data$/ }).click();
  await page
    .locator("summary", { hasText: "Backup, restore and delete" })
    .click();
  const last = page.getByRole("button", {
    name: "Delete all data",
    exact: true,
  });
  await last.scrollIntoViewIfNeeded();
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  const lastBox = await last.boundingBox();
  const menuBox = await mainMenu(page).boundingBox();
  expect(lastBox).not.toBeNull();
  expect(menuBox).not.toBeNull();
  if (lastBox && menuBox && (page.viewportSize()?.width ?? 0) < 1024)
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(menuBox.y);
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
});

test("reduced motion disables rendered transitions and animations", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await completeSetup(page);
  const menuButton = mainMenu(page).getByRole("button", { name: "Settings" });
  await menuButton.focus();
  await expect(menuButton).toHaveCSS("transition-duration", "0s");
  await expect(menuButton).toHaveCSS("animation-name", "none");
  await menuButton.click();
  await expect(
    page.getByRole("region", { name: "Settings", exact: true }),
  ).toHaveCSS("animation-name", "none");
});

test.describe("first-run setup", () => {
  test.use({ storageState: FRESH_STATE });

  test("onboarding traps focus and closing an unfinished setup saves no profile values", async ({
    page,
  }) => {
    await page.goto("/");
    const popup = page.getByRole("dialog", { name: "Getting started" });
    await expect(popup).toBeVisible();
    await popup.getByRole("button", { name: "Sign in", exact: true }).focus();
    await page.keyboard.press("Tab");
    await expect(
      popup.getByRole("button", { name: "Close", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(
      popup.getByRole("button", { name: "Sign in", exact: true }),
    ).toBeFocused();
    await popup.getByRole("button", { name: "Set me up", exact: true }).click();
    await popup.getByRole("spinbutton", { name: "FTP" }).fill("333");
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await page.reload();
    await expect(mainMenu(page)).toBeVisible();
    await expect(popup).toHaveCount(0);
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await expect(page.getByRole("spinbutton", { name: "FTP" })).toHaveValue("");
  });
});

test("Help & support in the sidebar opens Help on desktop", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 1024,
    "sidebar is desktop only",
  );
  await completeSetup(page);
  await page.getByRole("button", { name: "Help & support" }).click();
  await expect(
    page.getByRole("heading", { name: "Help" }).first(),
  ).toBeVisible();
});
