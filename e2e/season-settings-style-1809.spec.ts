import { expect, test } from "@playwright/test";
import { fakeAccount, layoutFaults } from "./helpers";

test("1809-S2 the season buttons sit apart and the Fitness form uses form styles", async ({
  page,
}) => {
  await fakeAccount(page, {
    settings: {
      seasonPlan: {
        holdFitness: 70,
        goals: [
          {
            kind: "base",
            name: "Winter",
            start: "2030-01-01",
            end: "2030-02-28",
          },
        ],
      },
    },
  });
  const settings = page.waitForResponse("**/api/records-settings");
  await page.goto("/settings");
  await settings;
  const section = page
    .locator("details")
    .filter({ has: page.getByText("Season plan", { exact: true }) })
    .last();
  await section.locator("summary").click();
  const box = async (name: string) => {
    const b = await section.getByRole("button", { name }).boundingBox();
    if (!b) throw new Error(`no box for ${name}`);
    return b;
  };
  const edit = await box("Edit Winter");
  const remove = await box("Remove Winter");
  expect(edit.y).toBe(remove.y);
  const add = await box("Add a race, season or base");
  const clear = await box("Clear season");
  expect(clear.y).toBeGreaterThanOrEqual(add.y + add.height + 8);
  expect(await layoutFaults(page)).toEqual([]);
  await section
    .getByRole("button", { name: "Change the Fitness to keep" })
    .click();
  const save = await box("Save");
  const cancel = await box("Cancel");
  expect(save.y).toBe(cancel.y);
  const gap =
    save.x < cancel.x
      ? cancel.x - (save.x + save.width)
      : save.x - (cancel.x + cancel.width);
  expect(gap).toBeGreaterThanOrEqual(8);
  const field = await section
    .getByLabel("Fitness to keep all year")
    .boundingBox();
  expect(field?.height ?? 0).toBeGreaterThanOrEqual(44);
});
