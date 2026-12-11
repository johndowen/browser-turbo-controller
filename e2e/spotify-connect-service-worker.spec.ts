import { expect, type Page, test } from "@playwright/test";
import { completeSetup, fakeAccount, mainMenu } from "./helpers";

test.use({ serviceWorkers: "allow" });

async function fakeSpotify(
  page: Page,
  answer: "approve" | "cancel" | "insufficient",
) {
  await page.context().route("https://api.spotify.com/v1/me", (route) =>
    route.fulfill({
      json: { product: "premium" },
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.context().route("https://accounts.spotify.com/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/token") {
      return route.fulfill({
        json: {
          access_token: "a",
          refresh_token: "r",
          expires_in: 3600,
          scope:
            "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-modify-private",
        },
        headers: { "access-control-allow-origin": "*" },
      });
    }
    const redirect = new URL(url.searchParams.get("redirect_uri") ?? "");
    const state = url.searchParams.get("state") ?? "";
    if (answer === "approve") redirect.searchParams.set("code", "fake-code");
    else if (answer === "insufficient")
      redirect.searchParams.set("error", "insufficient_scope");
    else redirect.searchParams.set("error", "access_denied");
    redirect.searchParams.set("state", state);
    return route.fulfill({
      status: 302,
      headers: { location: redirect.toString() },
    });
  });
}

async function openSettingsWithWorkerActive(page: Page) {
  await completeSetup(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".section", { hasText: "Connections" })
    .locator("summary")
    .first()
    .click();
}

async function signInThroughPopup(page: Page) {
  const popupOpened = page.waitForEvent("popup", { timeout: 5000 });
  await page.getByRole("button", { name: "Connect Spotify" }).click();
  const popup = await popupOpened.catch(() => {
    throw new Error("The Spotify popup never opened");
  });
  await expect
    .poll(() => popup.isClosed(), {
      timeout: 5000,
      message: "The Spotify popup never closed (callback page did not finish)",
    })
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

test("Connect Spotify finishes while the service worker is active", async ({
  page,
}) => {
  await fakeSpotify(page, "approve");
  await openSettingsWithWorkerActive(page);
  await signInThroughPopup(page);
  await expect(
    page.getByRole("region", { name: "Spotify" }).getByRole("status"),
  ).toHaveText("Connected", { timeout: 5000 });
});

test("cancelling in the popup shows Not connected while the service worker is active", async ({
  page,
}) => {
  await fakeSpotify(page, "cancel");
  await openSettingsWithWorkerActive(page);
  await signInThroughPopup(page);
  await expect(
    page.getByRole("region", { name: "Spotify" }).getByRole("status"),
  ).toHaveText("Not connected");
  await expect(
    page.getByRole("button", { name: "Connect Spotify" }),
  ).toBeEnabled();
});

test("a missing-permission error offers Connect again, and the retry keeps the dialog open until it finishes", async ({
  page,
}) => {
  await fakeSpotify(page, "insufficient");
  await openSettingsWithWorkerActive(page);
  await signInThroughPopup(page);
  const spotify = page.getByRole("region", { name: "Spotify" });
  await expect(spotify.getByRole("alert")).toContainText(
    "Spotify needs more permission",
  );
  await expect(spotify.getByRole("status")).toHaveText("Not connected");
  await fakeSpotify(page, "approve");
  const popupOpened = page.waitForEvent("popup", { timeout: 5000 });
  await spotify.getByRole("button", { name: "Connect again" }).click();
  const popup = await popupOpened;
  expect(popup.url()).not.toBe("");
  await expect(spotify.getByRole("status")).toHaveText("Connected", {
    timeout: 5000,
  });
});
