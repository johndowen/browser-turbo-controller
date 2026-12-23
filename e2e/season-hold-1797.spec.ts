import { expect, test } from "@playwright/test";
import { fakeAccount } from "./helpers";

const summer = {
  kind: "peak",
  name: "Summer peak",
  date: "2030-07-01",
  targetFitness: 90,
};

async function open(page: import("@playwright/test").Page) {
  await fakeAccount(page, {
    settings: { seasonPlan: { holdFitness: 70, goals: [summer] } },
  });
  const puts: { key: string; value: unknown }[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  const settings = page.waitForResponse("**/api/records-settings");
  await page.goto("/settings");
  await settings;
  const section = page
    .locator("details")
    .filter({ has: page.getByText("Season plan", { exact: true }) })
    .last();
  await section.locator("summary").click();
  return { section, puts };
}

test("1797-S3 a Rider changes the Fitness to keep on its own", async ({
  page,
}) => {
  const { section, puts } = await open(page);
  await expect(section.getByText("Fitness to keep: 70")).toBeVisible();
  await section
    .getByRole("button", { name: "Change the Fitness to keep" })
    .click();
  const field = section.getByLabel("Fitness to keep all year");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("70");
  await field.fill("75");
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await section.getByRole("button", { name: "Save" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({
      key: "seasonPlan",
      value: { holdFitness: 75, goals: [summer] },
    }),
  ]);
  await expect(section.getByText("Fitness to keep: 75")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(1);
});

test("1797-S4 a Rider clears the whole season after being asked", async ({
  page,
}) => {
  const { section, puts } = await open(page);
  await section.getByRole("button", { name: "Clear season" }).click();
  await expect(
    section.getByText(
      "Clear every race, season and base and the Fitness to keep?",
    ),
  ).toBeVisible();
  await expect(
    section.getByRole("button", { name: "Yes, clear" }),
  ).toBeFocused();
  expect(puts).toEqual([]);
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await section.getByRole("button", { name: "Yes, clear" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({ key: "seasonPlan", value: null }),
  ]);
  await expect(section.getByText("No season plan yet.")).toBeVisible();
  await expect(
    section.getByRole("button", { name: "Plan your season" }),
  ).toBeVisible();
});
