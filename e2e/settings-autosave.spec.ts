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

test("2036-S3 a Settings change that fails after leaving Settings shows on Calendar and comes back marked Not saved", async ({
  page,
}) => {
  await completeSetup(page);
  const held: (() => void)[] = [];
  await page.route("**/api/records-settings", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    await new Promise<void>((resolve) => held.push(resolve));
    return route.fulfill({ status: 503, body: "{}" });
  });
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const ftp = page.getByRole("spinbutton", { name: "FTP" });
  await ftp.fill("290");
  await ftp.press("Enter");
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  for (const release of held) release();
  await expect(
    page.getByText(
      "A Settings change was not saved: Could not save the setting.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(1);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("spinbutton", { name: "FTP" })).toHaveValue(
    "290",
  );
  await expect(
    page.getByRole("form", { name: "Rider profile" }).getByText("Not saved"),
  ).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(1);
});
