import { expect, test } from "@playwright/test";
import {
  completeSetup,
  FRESH_STATE,
  fakeAccount,
  mainMenu,
  openBlankWorkout,
  openWorkouts,
  reopenWorkout,
  saveWorkout,
} from "./helpers";

const notation = "Warmup\n-10m 60%\n\nMain set\n-40m 90%\n\nCooldown\n-10m 50%";

test("unsaved toolbar validates Name, then exposes saved actions in keyboard order", async ({
  page,
}) => {
  await completeSetup(page);
  await openBlankWorkout(page);
  const toolbar = page.locator(".wk-toolbar");
  await expect(toolbar).not.toContainText("Unsaved changes");
  await expect(toolbar.getByRole("button")).toHaveText(["Save"]);
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("");
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(toolbar).toContainText("A Workout needs a name");
  await expect(
    toolbar.getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
  await saveWorkout(page, "Hour ride", notation);
  await expect(toolbar.getByRole("button")).toHaveText([
    "Save",
    "Duplicate",
    "Export",
    "Delete",
    "Start ride",
  ]);
  await expect(
    toolbar.getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
  await name.focus();
  for (const label of ["Duplicate", "Export", "Delete", "Start ride"]) {
    await page.keyboard.press("Tab");
    await expect(
      toolbar.getByRole("button", { name: label, exact: true }),
    ).toBeFocused();
  }
  await page.reload();
  await reopenWorkout(page, "Hour ride");
  await expect(name).toHaveValue("Hour ride");
  await expect(
    page.getByRole("textbox", { name: "Workout notation" }),
  ).toHaveValue(notation);
});

test.describe("without an FTP", () => {
  test.use({ storageState: FRESH_STATE });
  test.beforeEach(async ({ page }) => {
    await fakeAccount(page);
  });

  test("1968-S2 saved Workout without FTP links to Settings and becomes rideable after saving FTP", async ({
    page,
  }) => {
    await completeSetup(page, null);
    await saveWorkout(page, "Percent only", "-5m 60%");
    await expect(
      page.getByRole("button", { name: "Start ride", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Set your FTP in Settings" })
      .click();
    const profile = page.getByRole("form", { name: "Rider profile" });
    await profile.getByRole("spinbutton", { name: "FTP" }).fill("200");
    await profile.getByRole("spinbutton", { name: "FTP" }).press("Enter");
    await expect(profile.getByRole("button")).toHaveCount(0);
    await expect(profile.getByRole("status")).toHaveText("Saved");
    await mainMenu(page).getByRole("button", { name: "Workouts" }).click();
    await reopenWorkout(page, "Percent only");
    await expect(
      page.getByRole("button", { name: "Start ride", exact: true }),
    ).toBeEnabled();
  });
});

test("Visual and Text modes share edits, remember the choice and focus invalid lines for repair", async ({
  page,
}) => {
  await completeSetup(page);
  await openBlankWorkout(page);
  await expect(
    page.getByRole("button", { name: "Text", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await saveWorkout(page, "Editor check", "-5m 60%");
  await page.getByRole("button", { name: "Visual", exact: true }).click();
  await page
    .getByRole("spinbutton", { name: "Step 1 power (% of FTP)", exact: true })
    .fill("80");
  await expect(page.locator(".vb-fields")).toContainText("= 160 W");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", {
      name: "Step 1 power (% of FTP)",
      exact: true,
    }),
  ).toHaveValue("60");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", {
      name: "Step 1 power (% of FTP)",
      exact: true,
    }),
  ).toHaveValue("80");
  await page.getByRole("button", { name: "Text", exact: true }).click();
  const text = page.getByRole("textbox", { name: "Workout notation" });
  await expect(text).toHaveValue(/80%/);
  const invalid = "Warmup\n-5m 60%\n-bad";
  await text.fill(invalid);
  await expect(page.getByRole("alert")).toContainText("Invalid Workout");
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Visual", exact: true }).click();
  await page.getByRole("button", { name: /Fix in Text mode/ }).click();
  await expect(text).toBeFocused();
  await expect
    .poll(() => text.evaluate((el: HTMLTextAreaElement) => el.selectionStart))
    .toBe(invalid.indexOf("-bad"));
  await text.fill("-5m 80%");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".wk-status")).toHaveText("Saved");
  await page.reload();
  await reopenWorkout(page, "Editor check");
  await expect(
    page.getByRole("button", { name: "Text", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(text).toHaveValue("-5m 80%");
});

test("Step, Ramp and Repeat actions are named and usable in Visual mode", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Visual actions", "-5m 60%");
  await page.getByRole("button", { name: "Visual", exact: true }).click();
  await page
    .getByRole("button", { name: "Select Step 1", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("textbox", { name: "Step 1 name", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Move Step 1 up", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Move Step 1 down", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Duplicate Step 1", exact: true })
    .click();
  await expect(
    page.getByRole("spinbutton", { name: "Step 2 minutes", exact: true }),
  ).toHaveValue("5");
  await page
    .getByRole("spinbutton", { name: "Step 2 minutes", exact: true })
    .fill("3");
  await page
    .getByRole("button", { name: "Move Step 2 up", exact: true })
    .click();
  await expect(
    page.getByRole("spinbutton", { name: "Step 1 minutes", exact: true }),
  ).toHaveValue("3");
  await page
    .getByRole("button", { name: "Delete Step 2", exact: true })
    .click();
  await page.getByRole("button", { name: "Make Ramp", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", {
      name: "Step 1 ramp start (% of FTP)",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Repeat Step 1", exact: true })
    .click();
  await expect(
    page.getByRole("spinbutton", { name: "Repeat 1 count", exact: true }),
  ).toHaveValue("2");
  await page
    .getByRole("button", { name: "Select Repeat 1 Step 1", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("spinbutton", {
      name: "Repeat 1 Step 1 minutes",
      exact: true,
    }),
  ).toBeFocused();
  await expect(
    page
      .getByRole("group", { name: "Repeat 1 Step 1 actions", exact: true })
      .getByRole("button", { name: "Duplicate Repeat 1 Step 1", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ungroup", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "Repeat 1 count", exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
});

test("delete confirmation can be cancelled with Escape before removing a saved Workout", async ({
  page,
}) => {
  const accountWorkouts = new Map<string, Record<string, unknown>>();
  await page.route("**/api/records-workouts**", (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const workout = JSON.parse(request.postData() ?? "{}");
      accountWorkouts.set(workout.id, workout);
      return route.fulfill({ json: { ok: true } });
    }
    if (request.method() === "DELETE") {
      accountWorkouts.delete(
        new URL(request.url()).searchParams.get("id") ?? "",
      );
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { workouts: [...accountWorkouts.values()] } });
  });
  await completeSetup(page);
  await saveWorkout(page, "Keep until confirmed", "-5m 60%");
  const remove = page
    .locator(".wk-toolbar")
    .getByRole("button", { name: "Delete", exact: true });
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Confirm" });
  await expect(dialog).toContainText('Delete "Keep until confirmed"');
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(remove).toBeFocused();
  await expect(
    page
      .getByRole("navigation", { name: "Workout Library" })
      .getByRole("button", { name: "Keep until confirmed", exact: true }),
  ).toBeVisible();
  await remove.click();
  await dialog.getByRole("button", { name: "OK", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No Workouts yet" }),
  ).toBeVisible();
  await page.reload();
  await openWorkouts(page);
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^Keep until confirmed/ }),
  ).toHaveCount(0);
});
