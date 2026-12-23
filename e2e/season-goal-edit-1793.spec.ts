import { expect, test } from "@playwright/test";
import { fakeAccount } from "./helpers";

const summer = {
  kind: "peak",
  name: "Summer peak",
  date: "2030-07-01",
  targetFitness: 90,
};
const winter = {
  kind: "base",
  name: "Winter base",
  start: "2029-11-01",
  end: "2030-02-28",
};

async function open(page: import("@playwright/test").Page) {
  await fakeAccount(page, {
    settings: { seasonPlan: { holdFitness: 70, goals: [summer, winter] } },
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

test("1793-S3 a Rider edits one goal and the rest stays", async ({ page }) => {
  const { section, puts } = await open(page);
  await section.getByRole("button", { name: "Edit Summer peak" }).click();
  await expect(section.getByLabel("Goal name")).toBeFocused();
  await expect(section.getByLabel("Goal name")).toHaveValue("Summer peak");
  await section.getByLabel("Date", { exact: true }).fill("2030-07-08");
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await section.getByRole("button", { name: "Save" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({
      key: "seasonPlan",
      value: {
        holdFitness: 70,
        goals: [{ ...summer, date: "2030-07-08" }, winter],
      },
    }),
  ]);
  await expect(section.locator("form")).toHaveCount(0);
  await expect(section.getByRole("listitem")).toHaveCount(2);
});

test("1793-S4 a Rider adds one goal and the rest stays", async ({ page }) => {
  const { section, puts } = await open(page);
  await section
    .getByRole("button", { name: "Add a race, season or base" })
    .click();
  await section.getByLabel("Kind").selectOption("raceSeason");
  await section.getByLabel("Goal name").fill("Cross");
  await section.getByLabel("Starts").fill("2030-09-01");
  await section.getByLabel("Ends").fill("2031-01-15");
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await section.getByRole("button", { name: "Save" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({
      key: "seasonPlan",
      value: {
        holdFitness: 70,
        goals: [
          summer,
          winter,
          {
            kind: "raceSeason",
            name: "Cross",
            start: "2030-09-01",
            end: "2031-01-15",
          },
        ],
      },
    }),
  ]);
  await expect(section.getByRole("listitem")).toHaveCount(3);
  await expect(section.getByRole("listitem").nth(2)).toContainText("Cross");
});
