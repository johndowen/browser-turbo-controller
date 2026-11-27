import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  layoutFaults,
  openMusicPanel,
  openSimulatedRide,
  saveWorkout,
  simulator,
} from "./helpers";

const SIGN_IN = {
  accessToken: "a",
  refreshToken: "r",
  expiresAt: 4_102_444_800_000,
  scope:
    "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-modify-private",
};
const SOURCES = {
  "rock/easy": "p1",
  "rock/steady": "p2",
  "rock/hard": "p3",
  "rock/all-out": "p4",
};

async function seed(page: Page, keys: Record<string, unknown>) {
  await page.addInitScript((entries) => {
    for (const [k, v] of Object.entries(entries))
      localStorage.setItem(k, JSON.stringify(v));
  }, keys);
}

async function openPreRide(page: Page) {
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await page.getByRole("button", { name: "Use simulated Turbo" }).click();
}

test("PreRide fits the width with the Connect a Music Service link", async ({
  page,
}) => {
  await openPreRide(page);
  await expect(
    page.getByRole("button", { name: "Connect a Music Service" }),
  ).toBeVisible();
  await expect(page.getByRole("group", { name: "Genre" })).toHaveCount(0);
  expect(await layoutFaults(page), "PreRide with the link").toEqual([]);
});

test("PreRide fits the width with the suggested playlists offer", async ({
  page,
}) => {
  await seed(page, { "spotify-sign-in": SIGN_IN });
  await openPreRide(page);
  await expect(
    page.getByRole("button", { name: "Add suggested playlists" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "PreRide with the offer").toEqual([]);
});

test("PreRide fits the width with the Genre picker, remembers the Genre and shows a music problem", async ({
  page,
}) => {
  await seed(page, {
    "spotify-sign-in": SIGN_IN,
    "spotify-music-sources": SOURCES,
    "music-genre": "off",
  });
  await page.route("https://api.spotify.com/**", (r) => r.abort());
  await openPreRide(page);
  const genre = page.getByRole("group", { name: "Genre" });
  await expect(genre).toBeVisible();
  expect(await layoutFaults(page), "PreRide with the picker").toEqual([]);
  // A click that lands while the screen is still settling can be lost, so
  // click again until the Genre is saved.
  await expect(async () => {
    await genre.getByRole("button", { name: "Rock" }).click();
    expect(await page.evaluate(() => localStorage.getItem("music-genre"))).toBe(
      '"rock"',
    );
  }).toPass({ timeout: 15000 });
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Spotify could not be reached.",
  );
  await expect(
    page.getByRole("button", { name: "Ride without music" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "PreRide with the problem").toEqual([]);
  await page.getByRole("button", { name: "Ride without music" }).click();
  await expect(
    page.getByRole("region", { name: "Ride controls", exact: true }),
  ).toBeVisible();
});

test("the Ride screen fits the width with the music notice showing", async ({
  page,
}) => {
  await seed(page, {
    "spotify-sign-in": SIGN_IN,
    "spotify-music-sources": SOURCES,
    "music-genre": "rock",
  });
  await page.route("https://sdk.scdn.co/**", (r) => r.abort());
  await page.route("https://api.spotify.com/v1/playlists/**", (r) =>
    r.fulfill({
      json: {
        items: [{ item: { id: "t1", duration_ms: 200_000 } }],
        next: null,
      },
    }),
  );
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await simulator(page).locator("summary").click();
  await openMusicPanel(page);
  await expect(
    page.getByText(
      "Music stopped. Spotify could not be reached. The Ride carries on.",
    ),
  ).toBeVisible({ timeout: 15_000 });
  expect(await layoutFaults(page), "Ride with the notice").toEqual([]);
});

test("the Ride screen fits the width with the music controls, which work by keyboard", async ({
  page,
}) => {
  await seed(page, {
    "spotify-sign-in": SIGN_IN,
    "spotify-music-sources": SOURCES,
    "music-genre": "rock",
  });
  await page.addInitScript(() => {
    const ok = () => Promise.resolve();
    Object.assign(window, {
      Spotify: {
        Player: class {
          addListener(event: string, fn: (d: unknown) => void) {
            if (event === "ready") setTimeout(() => fn({ device_id: "d" }), 0);
          }
          connect = () => Promise.resolve(true);
          disconnect = () => {};
          pause = ok;
          resume = ok;
          setVolume = ok;
          activateElement = ok;
        },
      },
    });
  });
  await page.route("https://api.spotify.com/**", (r) =>
    r.request().url().includes("/playlists/")
      ? r.fulfill({
          json: {
            items: [{ item: { id: "t1", duration_ms: 600_000 } }],
            next: null,
          },
        })
      : r.fulfill({ status: 204, body: "" }),
  );
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  await openMusicPanel(page);
  const music = page.getByRole("group", { name: "Music" });
  await expect(music).toBeVisible();
  await music.getByRole("button", { name: "Mute" }).focus();
  await page.keyboard.press("Enter");
  await expect(music.getByRole("button", { name: "Unmute" })).toBeVisible();
  await expect(music.getByRole("slider", { name: "Volume" })).toBeVisible();
  expect(await layoutFaults(page), "Ride with the music controls").toEqual([]);
});

test("the Ride screen shows music off, and the genre picker, and both fit the width", async ({
  page,
}) => {
  await seed(page, {
    "spotify-sign-in": SIGN_IN,
    "spotify-music-sources": SOURCES,
    "music-genre": "off",
  });
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  await expect(page.locator(".ride-dock__song")).toHaveText("Start music");
  await openMusicPanel(page);
  expect(await layoutFaults(page), "Ride with music off").toEqual([]);
  await page
    .getByRole("region", { name: "Music and Coach" })
    .getByRole("button", { name: "Start music", exact: true })
    .click();
  await expect(page.getByRole("group", { name: "Genre" })).toBeVisible();
  expect(await layoutFaults(page), "Ride choosing a genre").toEqual([]);
});

test("the Ride screen does not list songs with music off", async ({ page }) => {
  await seed(page, {
    "spotify-sign-in": SIGN_IN,
    "spotify-music-sources": SOURCES,
    "music-genre": "off",
  });
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  await expect(page.getByRole("region", { name: "Soundtrack" })).toHaveCount(0);
});
