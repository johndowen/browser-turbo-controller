import { expect, test } from "@playwright/test";
import { fakeAccount, mainMenu } from "./helpers";

test("1772-S3 a Rider without a season plan is asked once, Not now is saved, and after a reload the dialog stays away", async ({
  page,
}) => {
  await fakeAccount(page, { seasonAsked: false });
  const puts: { key: string; value: unknown }[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "PUT" &&
      request.url().includes("/api/records-settings")
    )
      puts.push(JSON.parse(request.postData() ?? "{}"));
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Your season" });
  await expect(
    dialog.getByRole("group", {
      name: "What are you training for this season?",
    }),
  ).toBeVisible();
  const sent = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      request.url().includes("/api/records-settings"),
  );
  await dialog.getByRole("button", { name: "Not now" }).click();
  await sent;
  await expect(dialog).toHaveCount(0);
  expect(puts).toHaveLength(1);
  expect(puts[0]?.key).toBe("seasonPlanAsked");
  expect(puts[0]?.value).toBe(true);
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      response.url().includes("/api/records-settings"),
  );
  await page.reload();
  await answered;
  await expect(mainMenu(page)).toBeVisible();
  await expect(dialog).toHaveCount(0);
});
