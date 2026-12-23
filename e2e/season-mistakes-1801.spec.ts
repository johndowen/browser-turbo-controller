import { expect, test } from "@playwright/test";
import { fakeAccount } from "./helpers";

function watchPuts(page: import("@playwright/test").Page) {
  const puts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(r.url());
  });
  return puts;
}

async function openSection(page: import("@playwright/test").Page) {
  const settings = page.waitForResponse("**/api/records-settings");
  await page.goto("/settings");
  await settings;
  const section = page
    .locator("details")
    .filter({ has: page.getByText("Season plan", { exact: true }) })
    .last();
  await section.locator("summary").click();
  return section;
}

test("1801-S3 a refused goal edit says what is wrong beside the field", async ({
  page,
}) => {
  await fakeAccount(page, {
    settings: {
      seasonPlan: {
        holdFitness: 70,
        goals: [
          {
            kind: "peak",
            name: "Summer peak",
            date: "2030-07-01",
            targetFitness: 90,
          },
        ],
      },
    },
  });
  const puts = watchPuts(page);
  const section = await openSection(page);
  await section.getByRole("button", { name: "Edit Summer peak" }).click();
  await section.getByLabel("Goal name").fill("");
  await section.getByLabel("Target Fitness (optional)").fill("300");
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByLabel("Goal name")).toHaveAccessibleDescription(
    "Enter a name.",
  );
  await expect(section.getByLabel("Goal name")).toBeFocused();
  await expect(
    section.getByLabel("Target Fitness (optional)"),
  ).toHaveAccessibleDescription("A Fitness from 1 to 200, or leave it empty.");
  await expect(
    section.getByLabel("Date", { exact: true }),
  ).toHaveAccessibleDescription("");
  expect(puts).toEqual([]);
});

test("1801-S4 a refused Next says what is wrong in the second event", async ({
  page,
}) => {
  await fakeAccount(page, { settings: {} });
  const puts = watchPuts(page);
  const section = await openSection(page);
  await section.getByRole("button", { name: "Plan your season" }).click();
  await section.getByText("A race or event on a date").click();
  await section.getByRole("button", { name: "Next" }).click();
  await section.getByRole("button", { name: "Add another event" }).click();
  const groups = section.getByRole("group", { name: "A race or event" });
  await groups.nth(0).getByLabel("Goal name").fill("Spring race");
  await groups.nth(0).getByLabel("Date", { exact: true }).fill("2030-03-05");
  await section.getByRole("button", { name: "Next" }).click();
  await expect(
    groups.nth(1).getByLabel("Goal name"),
  ).toHaveAccessibleDescription("Enter a name.");
  await expect(groups.nth(1).getByLabel("Goal name")).toBeFocused();
  await expect(
    groups.nth(1).getByLabel("Date", { exact: true }),
  ).toHaveAccessibleDescription("Enter the date.");
  await expect(
    groups.nth(0).getByLabel("Goal name"),
  ).toHaveAccessibleDescription("");
  await expect(
    section.getByRole("button", { name: "Add another event" }),
  ).toBeVisible();
  expect(puts).toEqual([]);
});
