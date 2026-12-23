import { expect, test } from "@playwright/test";

test("the verification Rider signs in, sees Fitness today and loads Settings", async ({
  page,
}) => {
  const email = process.env.VERIFY_USER ?? "";
  const code = process.env.VERIFY_PASSWORD ?? "";
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from your email").fill(code);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  const seasonDialog = page.getByRole("dialog", { name: "Your season" });
  const fitnessButton = page
    .getByRole("navigation")
    .getByRole("button", { name: "Fitness" });
  await seasonDialog.or(fitnessButton).first().waitFor();
  if (await seasonDialog.isVisible()) {
    await seasonDialog.getByRole("button", { name: "Not now" }).click();
    await expect(seasonDialog).toBeHidden();
  }

  await fitnessButton.click();
  await expect(page.locator("dl.fitness-today dd").first()).toHaveText(
    /^-?\d+\.\d$/,
  );

  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
