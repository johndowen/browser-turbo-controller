import { expect, test } from "@playwright/test";
import { WHATS_NEW } from "../packages/web/src/whatsNew";
import { fakeAccount } from "./helpers";

const first = WHATS_NEW[0];
if (!first) throw new Error("WHATS_NEW is empty");

test("2074-S5 Got it keeps What's new away on every device", async ({
  page,
}) => {
  await fakeAccount(page, {
    whatsNewSeen: false,
    days: [{ date: first.date, load: 40, fitness: 10, fatigue: 10, form: 0 }],
  });
  const puts: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "What's new" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(first.text);
  await dialog.getByRole("button", { name: "Got it" }).click();
  await expect(dialog).toBeHidden();
  expect(puts).toEqual([
    expect.objectContaining({ key: "whatsNewSeen", value: first.id }),
  ]);
  const settings = page.waitForResponse(
    (r) =>
      r.url().includes("/api/records-settings") &&
      r.request().method() === "GET",
  );
  await page.goto("/");
  await settings;
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(dialog).toBeHidden();
});
