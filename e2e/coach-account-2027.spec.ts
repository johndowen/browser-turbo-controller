import { expect, test } from "@playwright/test";
import {
  fakeAccount,
  openMusicPanel,
  openSimulatedRide,
  saveWorkout,
} from "./helpers";

test("2027-S4 the account's Coach choice shows and a change goes to the account", async ({
  page,
}) => {
  await fakeAccount(page, {
    settings: { coach: { on: true, volume: 0.4, style: "aggressive" } },
  });
  const puts: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  const asked = page.waitForResponse(
    (r) =>
      r.url().includes("/api/records-settings") &&
      r.request().method() === "GET",
  );
  await page.goto("/");
  await asked;
  await saveWorkout(page, "Two steps", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  const panel = await openMusicPanel(page);
  const coach = panel.getByRole("region", { name: "Coach" });
  await expect(coach.getByRole("button", { name: "Coach on" })).toBeVisible();
  await expect(coach.getByRole("slider")).toHaveValue("40");
  await page.keyboard.press("c");
  await expect(coach.getByRole("button", { name: "Coach off" })).toBeVisible();
  await expect.poll(() => puts.length).toBe(1);
  expect(puts).toEqual([
    {
      key: "coach",
      value: { on: false, volume: 0.4, style: "aggressive" },
      at: expect.any(Number),
    },
  ]);
});
