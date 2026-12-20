import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  openSimulatedRide,
  reopenWorkout,
  saveWorkout,
  simulator,
} from "./helpers";

const CONNECT = { timeout: 45_000 };

const remoteCard = (page: Page) =>
  page.locator(".devices__kind", { hasText: "Remote" });

test("Pauses and Resumes a Ride from the Remote and the Ride screen follows", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.goto("/devices");
  await remoteCard(page)
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const link = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!link) throw new Error("No pairing link shown");
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);

  await page.goto("/");
  await reopenWorkout(page, "Short");
  await openSimulatedRide(page);
  await expect(page.getByText("Remote connected")).toBeVisible(CONNECT);
  await expect(phone.getByText("Paused", { exact: true })).toBeVisible(CONNECT);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  const pause = phone.getByRole("button", { name: "Pause", exact: true });
  await expect(pause).toBeVisible(CONNECT);
  await expect(
    phone.getByRole("button", { name: /Finish|Discard/ }),
  ).toHaveCount(0);
  await pause.click();
  await expect(page.locator(".ride-toast")).toHaveText("Paused");
  const resume = phone.getByRole("button", { name: "Resume", exact: true });
  await expect(resume).toBeVisible(CONNECT);
  await resume.click();
  await expect(page.locator(".ride-toast")).toHaveText("Resumed");
  await expect(pause).toBeVisible(CONNECT);

  await expect(phone.locator(".remote-page__step")).toContainText("Main set");
  await expect(phone.locator(".remote-page__step")).toContainText("left");
  const target = phone.locator(".remote-readouts__target");
  await expect(target).toHaveText(/^Target \d+ W$/);
  await expect(phone.getByLabel("Power")).toHaveText(/^\d+$/, CONNECT);
  await expect(
    phone.locator(".ride-pill").filter({ hasText: "Heart rate" }),
  ).toContainText("bpm");
  const before = Number(
    ((await target.textContent()) ?? "").replace(/\D/g, ""),
  );
  await phone.getByRole("button", { name: "+1%", exact: true }).click();
  await expect(page.locator(".ride-toast")).toHaveText("Intensity raised");
  await expect
    .poll(async () =>
      Number(((await target.textContent()) ?? "").replace(/\D/g, "")),
    )
    .toBeGreaterThan(before);
  await expect(
    phone.getByLabel("Intensity as percent of Target"),
  ).toContainText("101%");
  await phone.getByRole("button", { name: "Lap", exact: true }).click();
  await expect(page.locator(".ride-toast")).toHaveText("Lap added");
  await phone.getByRole("button", { name: "Skip step", exact: true }).click();
  await expect(page.locator(".ride-toast")).toHaveText("Step skipped");
  await phone.screenshot({ path: "shots/remote-ride-phone.png" });
  await context.close();
});

test("the Remote page requests a screen Wake Lock once connected", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await completeSetup(page);
  await page.goto("/devices");
  await remoteCard(page)
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const link = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!link) throw new Error("No pairing link shown");
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.addInitScript(() => {
    const log = { requests: 0, releases: 0 };
    Object.assign(window, { wakeLockLog: log });
    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: {
        request: async () => {
          log.requests++;
          return {
            release: async () => {
              log.releases++;
            },
          };
        },
      },
    });
  });
  const counts = () =>
    phone.evaluate((): { requests: number; releases: number } =>
      Reflect.get(window, "wakeLockLog"),
    );
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);
  await expect.poll(async () => (await counts()).requests).toBe(1);
  await page.goto("/");
  await context.close();
});

test("the Remote page opens normally where Wake Lock is unsupported", async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.addInitScript(() => {
    Object.defineProperty(navigator, "wakeLock", { value: undefined });
  });
  await phone.goto("/remote.html");
  await expect(phone.getByText("Not paired")).toBeVisible();
  await context.close();
});

test("the Remote page is installable with its own manifest that starts on the Remote page", async ({
  page,
}) => {
  await page.goto("/remote.html");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const response = await page.request.get(new URL(href ?? "", page.url()).href);
  const manifest = await response.json();
  expect(new URL(manifest.start_url, page.url()).pathname).toBe("/remote.html");
  expect(manifest.name).toBe("Lactic Lair Remote");
});

test("a lost Remote never affects the Ride, and the Remote reconnects", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.goto("/devices");
  await remoteCard(page)
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const link = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!link) throw new Error("No pairing link shown");
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(CONNECT);
  await page.goto("/");
  await reopenWorkout(page, "Short");
  await openSimulatedRide(page);
  await expect(page.getByText("Remote connected")).toBeVisible(CONNECT);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(
    phone.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible(CONNECT);

  await phone.close();
  await expect(page.getByText("Remote disconnected")).toBeVisible(CONNECT);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.locator(".ride-toast")).toHaveText("Paused");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(page.locator(".ride-toast")).toHaveText("Resumed");

  const again = await context.newPage();
  await again.goto(link);
  await expect(page.getByText("Remote connected")).toBeVisible(CONNECT);
  await expect(
    again.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible(CONNECT);
  await context.close();
});

test("the Ride screen offers Pair a Remote when none is paired", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  await page
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Connect Remote" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Pairing QR that opens the Remote" }),
  ).toBeVisible();
});
