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

  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Fitness" })
    .click();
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
