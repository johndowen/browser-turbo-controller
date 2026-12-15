import { expect, type Page, test } from "@playwright/test";
import { completeSetup } from "./helpers";

const CONNECT = { timeout: 45_000 };

async function openDevices(page: Page) {
  await completeSetup(page);
  await page.goto("/devices");
  await expect(page.getByRole("region", { name: "Devices" })).toBeVisible();
}

const remoteCard = (page: Page) =>
  page.locator(".devices__kind", { hasText: "Remote" });

async function pairedLink(page: Page): Promise<string> {
  const href = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!href) throw new Error("No pairing link shown");
  return href;
}

test("pairs a Remote by link, connects over WebRTC, reconnects after reloads, forgets and replaces", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await openDevices(page);
  await expect(remoteCard(page)).toContainText("No Remote paired");
  await remoteCard(page)
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  await expect(remoteCard(page)).toContainText("Waiting for your phone");
  await expect(
    remoteCard(page).getByRole("button", { name: "Cancel", exact: true }),
  ).toBeVisible();
  await expect(
    remoteCard(page).getByRole("button", { name: "Pair a different Remote" }),
  ).toHaveCount(0);

  const link = await pairedLink(page);
  const secret = new URL(link).hash.slice(1);
  expect(new URL(link).pathname).toBe("/remote.html");
  expect(new URL(link).search).toBe("");
  expect(secret).toMatch(/^[0-9a-f]{32}$/);
  await expect(page.getByRole("img", { name: /Pairing QR/ })).toBeVisible();

  const remoteContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await remoteContext.newPage();
  const requested: string[] = [];
  phone.on("request", (request) => requested.push(request.url()));
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);
  await expect(remoteCard(page)).toContainText("Remote connected", CONNECT);
  expect(requested.filter((url) => url.includes(secret))).toEqual([]);
  expect(phone.url()).not.toContain(secret);

  await phone.goto("/remote.html");
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);

  await page.reload();
  await expect(remoteCard(page)).toContainText("Remote connected", CONNECT);
  await expect(phone.getByText("No Ride in progress")).toBeVisible();

  const stored = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith("remote")),
  );
  expect(stored).toEqual(["remote-pairing", "remote-pairing-confirmed"]);

  await remoteCard(page)
    .getByRole("button", { name: "Forget Remote", exact: true })
    .click();
  await expect(remoteCard(page)).toContainText("No Remote paired");
  await expect(phone.getByText("Waiting for the computer")).toBeVisible(
    CONNECT,
  );
  await page.reload();
  await expect(remoteCard(page)).toContainText("No Remote paired");

  await remoteCard(page)
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const second = await pairedLink(page);
  await phone.goto(second);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);
  await remoteCard(page)
    .getByRole("button", { name: "Pair a different Remote", exact: true })
    .click();
  expect(await pairedLink(page)).not.toBe(second);
  await expect(phone.getByText("Waiting for the computer")).toBeVisible(
    CONNECT,
  );

  await page.close();
  await expect(phone.getByText("Waiting for the computer")).toBeVisible();
  await remoteContext.close();
});

test("the Remote page says Not paired until it has been paired", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.goto("/remote.html");
  await expect(phone.getByText("Not paired")).toBeVisible();
  await context.close();
});

test("Delete this device's data removes the Remote pairing", async ({
  page,
}) => {
  await openDevices(page);
  await remoteCard(page)
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  await expect(remoteCard(page)).toContainText("Waiting for your phone");
  await page.goto("/settings");
  await page.locator("summary", { hasText: /^Data$/ }).click();
  await page
    .locator("summary", { hasText: "Backup, restore and delete" })
    .click();
  await page
    .getByRole("button", { name: "Delete this device's data", exact: true })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "OK" }).click();
  await expect(page.getByText("This device's data was deleted.")).toBeVisible();
  const stored = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith("remote")),
  );
  expect(stored).toEqual([]);
});
