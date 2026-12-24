import { expect, test } from "@playwright/test";
import { fakeAccount } from "./helpers";

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

test("1831-S4 Not now is stored on the account and hides the line", async ({
  page,
}) => {
  await fakeAccount(page, {
    days: [{ date: day(0), load: 0, fitness: 30, fatigue: 0, form: 0 }],
    settings: {
      seasonPlan: {
        holdFitness: null,
        goals: [
          {
            kind: "peak",
            name: "Summer peak",
            date: day(28),
            targetFitness: 200,
          },
        ],
      },
    },
  });
  const puts: { key: string; value: unknown }[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  await page.goto("/calendar");
  const line = page.getByText(/^Behind for Summer peak:/);
  await expect(line).toBeVisible();
  const put = page.waitForRequest(
    (r) => r.method() === "PUT" && r.url().includes("/api/records-settings"),
  );
  await page.getByRole("button", { name: "Not now" }).click();
  await put;
  expect(puts).toEqual([
    expect.objectContaining({ key: "peakOfferDeclined", value: true }),
  ]);
  await expect(line).toHaveCount(0);
});

test("1832-S3 Plan the rides puts a ride on each free day and the line goes", async ({
  page,
}) => {
  await fakeAccount(page, {
    days: [{ date: day(0), load: 0, fitness: 30, fatigue: 0, form: 0 }],
    plans: [{ date: day(5), name: "Mine", text: "-60m 75%", load: 60 }],
    settings: {
      ftp: 250,
      seasonPlan: {
        holdFitness: null,
        goals: [
          {
            kind: "peak",
            name: "Summer peak",
            date: day(10),
            targetFitness: 40,
          },
        ],
      },
    },
  });
  const puts: { date: string; name: string }[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-plans"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  await page.goto("/calendar");
  await expect(page.getByText(/^Behind for Summer peak:/)).toBeVisible();
  await page.getByRole("button", { name: "Plan the rides" }).click();
  await expect(page.getByText(/^Behind for/)).toHaveCount(0);
  const dates = puts.map((p) => p.date).sort();
  const expected = [1, 2, 3, 4, 6, 7, 8, 9, 10].map(day);
  expect(dates).toEqual(expected);
  for (const p of puts) expect(p.name).toMatch(/^Endurance \d+ min$/);
});
