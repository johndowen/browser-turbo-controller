import { expect, test } from "@playwright/test";
import { fakeAccount } from "./helpers";

test("1773-S3 a Rider with no plan plans the season from Settings", async ({
  page,
}) => {
  await fakeAccount(page, {
    days: [{ date: "2030-01-01", load: 0, fitness: 63.6, fatigue: 0, form: 0 }],
  });
  const puts: { key: string; value: unknown }[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  const fitness = page.waitForResponse("**/api/fitness");
  await page.goto("/settings");
  await fitness;
  const section = page
    .locator("details")
    .filter({ has: page.getByText("Season plan", { exact: true }) })
    .last();
  await section.locator("summary").click();
  await section.getByRole("button", { name: "Plan your season" }).click();
  await section.getByText("Just staying fit").click();
  await section.getByRole("button", { name: "Next" }).click();
  await expect(section.getByLabel("Fitness to keep all year")).toHaveValue(
    "64",
  );
  await section.getByRole("button", { name: "Next" }).click();
  await expect(section.getByText("Keeping Fitness near 64")).toBeVisible();
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await section.getByRole("button", { name: "Save" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({
      key: "seasonPlan",
      value: { holdFitness: 64, goals: [] },
    }),
  ]);
  await expect(
    section.getByText("You can change this any time in Settings."),
  ).toBeVisible();
  await section.getByRole("button", { name: "Done" }).click();
  await expect(
    section.getByText("Hold: keeping Fitness near 64"),
  ).toBeVisible();
  await expect(
    section.getByRole("button", { name: "Clear season" }),
  ).toBeVisible();
});
