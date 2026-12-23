import { expect, test } from "@playwright/test";
import { fakeAccount } from "./helpers";

test("1789-S3 a Rider takes one goal off the season and the rest stays", async ({
  page,
}) => {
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
  await expect(section.getByRole("listitem")).toHaveCount(2);
  await expect(section.getByRole("listitem").first()).toContainText(
    "Winter base",
  );
  await expect(section.getByRole("listitem").nth(1)).toContainText(
    "Summer peak",
  );
  await section.getByRole("button", { name: "Remove Summer peak" }).click();
  await expect(section.getByText("Remove Summer peak?")).toBeVisible();
  await expect(
    section.getByRole("button", { name: "Yes, remove" }),
  ).toBeFocused();
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await section.getByRole("button", { name: "Yes, remove" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({
      key: "seasonPlan",
      value: { holdFitness: 70, goals: [winter] },
    }),
  ]);
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await expect(section.getByRole("listitem")).toContainText("Winter base");
});
