import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  layoutFaults,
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
  await genre.getByRole("button", { name: "Rock" }).click();
  expect(await page.evaluate(() => localStorage.getItem("music-genre"))).toBe(
    '"rock"',
  );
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
  await expect(
    page.getByText(
      "Music stopped. Spotify could not be reached. The Ride carries on.",
    ),
  ).toBeVisible({ timeout: 15_000 });
  await simulator(page).locator("summary").click();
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
  await expect(page.getByText("Music off", { exact: true })).toBeVisible();
  expect(await layoutFaults(page), "Ride with music off").toEqual([]);
  await page.getByRole("button", { name: "Start music" }).click();
  await expect(page.getByRole("group", { name: "Genre" })).toBeVisible();
  expect(await layoutFaults(page), "Ride choosing a genre").toEqual([]);
});

test("the Ride screen lists the song now and the songs coming up, fits the width, and keeps the control bar in view", async ({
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
  await page.route("https://api.spotify.com/**", (r) => {
    const url = r.request().url();
    if (!url.includes("/playlists/"))
      return r.fulfill({ status: 204, body: "" });
    const list = url.split("/playlists/")[1]?.split("/")[0];
    return r.fulfill({
      json: {
        items: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
          item: {
            id: `${list}-${n}`,
            name: `A long song title number ${n} that has to wrap`,
            duration_ms: 120_000,
            artists: [{ name: `Artist ${n}` }],
          },
        })),
        next: null,
      },
    });
  });
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await openSimulatedRide(page);
  const songs = page.getByRole("region", { name: "Soundtrack" });
  await expect(songs).toBeVisible();
  await expect(songs.getByText("left")).toBeVisible();
  await expect(songs.getByRole("list", { name: "Coming up" })).toBeVisible();
  expect(await songs.getByRole("listitem").count()).toBeGreaterThanOrEqual(5);
  const bar = page.getByRole("region", { name: "Ride controls", exact: true });
  await expect(bar).toBeInViewport();
  expect(await layoutFaults(page), "Ride with the song list").toEqual([]);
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
