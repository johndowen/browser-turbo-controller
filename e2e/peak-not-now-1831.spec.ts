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
