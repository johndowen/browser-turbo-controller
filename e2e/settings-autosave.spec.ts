import { expect, test } from "@playwright/test";
import { completeSetup, fakeAccount, mainMenu } from "./helpers";

test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

test("1968-S1 Settings save themselves as the Rider types and keep the last good value while a field is not valid yet", async ({
  page,
}) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const profile = page.getByRole("form", { name: "Rider profile" });
  await expect(profile.getByRole("button")).toHaveCount(0);

  const weight = profile.getByRole("spinbutton", { name: "Weight" });
  await weight.fill("81");
  await weight.press("Enter");
  await expect(profile.getByRole("status")).toHaveText("Saved");
  await expect(weight).toBeFocused();

  await weight.fill("");
  await weight.press("Enter");
  await expect(profile.getByRole("alert")).toContainText("Not applied yet");
  await expect(weight).toBeFocused();

  await profile.getByRole("spinbutton", { name: "Fitness" }).fill("40");
  await profile.getByRole("spinbutton", { name: "Fitness" }).press("Enter");
  await expect(profile.getByText("Enter both starting Fitness")).toContainText(
    "Not applied yet",
  );
  await profile.getByRole("spinbutton", { name: "Fatigue" }).fill("50");
  await profile.getByRole("spinbutton", { name: "Fatigue" }).press("Enter");
  await weight.fill("82");
  await weight.press("Enter");
  await expect(profile.getByRole("status")).toHaveText("Saved");

  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("spinbutton", { name: "Weight" })).toHaveValue(
    "82",
  );
  await expect(page.getByRole("spinbutton", { name: "Fitness" })).toHaveValue(
    "40",
  );
  await expect(page.getByRole("spinbutton", { name: "Fatigue" })).toHaveValue(
    "50",
  );
});

test("a half-typed Weight does not replace the saved Weight after a reload", async ({
  page,
}) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const profile = page.getByRole("form", { name: "Rider profile" });
  await profile.getByRole("spinbutton", { name: "Weight" }).fill("77");
  await profile.getByRole("spinbutton", { name: "Weight" }).press("Enter");
  await expect(profile.getByRole("status")).toHaveText("Saved");
  await profile.getByRole("spinbutton", { name: "Weight" }).fill("");
  await profile.getByRole("spinbutton", { name: "Weight" }).press("Enter");
  await expect(profile.getByRole("alert")).toBeVisible();
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("spinbutton", { name: "Weight" })).toHaveValue(
    "77",
  );
});
