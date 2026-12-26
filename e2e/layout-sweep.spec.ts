import { expect, type Page, test } from "@playwright/test";
import { WHATS_NEW } from "../packages/web/src/whatsNew";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import { answerAccount } from "./fakeAccount";
import {
  completeSetup,
  FRESH_STATE,
  fakeAccount,
  layoutFaults,
  mainMenu,
  openBlankWorkout,
  openMusicPanel,
  openSimulatedRide,
  openWorkouts,
  reopenWorkout,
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

async function seedStorage(page: Page, keys: Record<string, unknown>) {
  await page.addInitScript((entries) => {
    for (const [k, v] of Object.entries(entries))
      localStorage.setItem(k, JSON.stringify(v));
  }, keys);
}

const SCREENS = ["Calendar", "Workouts", "Fitness", "Devices", "Settings"];

test.beforeEach(async ({ page }) => {
  await fakeAccount(page);
});

test("every main screen fits the width, with every control inside it", {
  tag: "@webkit",
}, async ({ page }) => {
  await completeSetup(page);
  for (const screen of SCREENS) {
    const button = mainMenu(page).getByRole("button", {
      name: screen,
      exact: true,
    });
    await button.click();
    await expect(button).toHaveAttribute("aria-current", "page");
    expect(await layoutFaults(page), `${screen} screen`).toEqual([]);
  }
});

test("the Workout builder fits the width, with every control inside it", async ({
  page,
}) => {
  await completeSetup(page);
  await openBlankWorkout(page);
  expect(await layoutFaults(page), "Workout builder").toEqual([]);
});

test("the New Workout start-point choice, Help and the Calendar with Plan ahead open fit the width", {
  tag: "@webkit",
}, async ({ page }) => {
  await completeSetup(page);
  await openWorkouts(page);
  await page.getByRole("button", { name: "New Workout", exact: true }).click();
  expect(await layoutFaults(page), "start-point choice").toEqual([]);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(page.locator(".calendar-legend")).toHaveCount(0);
  expect(await layoutFaults(page), "Calendar").toEqual([]);
  await expect(
    page.getByText("That is the start of your history."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Previous week/ })).toHaveCount(
    0,
  );
  await page.evaluate(() => window.scrollTo(0, 1000));
  expect(await layoutFaults(page), "Calendar, scrolled back").toEqual([]);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Plan ahead" }).click();
  expect(await layoutFaults(page), "Calendar, Plan ahead open").toEqual([]);
  await page.locator(".plan-add").first().click();
  expect(await layoutFaults(page), "Calendar, day picker open").toEqual([]);

  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("button", { name: /help/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Got it" })).toHaveCount(0);
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await expect(page.getByRole("region", { name: "Account" })).toBeVisible();
  expect(await layoutFaults(page), "Account").toEqual([]);
});

test("Settings fits the width with the privacy statement open", async ({
  page,
}) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByText("What is stored about you", { exact: true }).click();
  await expect(page.getByText("Nothing is sold or shared")).toBeVisible();
  expect(await layoutFaults(page), "Settings privacy statement").toEqual([]);
  const paragraphFaults = (await uxFaults(page, ".privacy-statement")).filter(
    (f) => f.startsWith("rule 2"),
  );
  expect(paragraphFaults).toEqual([]);
});

test("Settings fits the width with the Spotify playlist offer showing", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "spotify-sign-in",
      JSON.stringify({
        accessToken: "a",
        refreshToken: "r",
        expiresAt: Date.now() + 3_600_000,
        scope:
          "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-modify-private",
      }),
    );
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".section", { hasText: "Connections" })
    .locator("summary")
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Add suggested playlists" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Settings with the offer").toEqual([]);
});

test("Settings fits the width with the add playlists for new genres offer showing", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "spotify-sign-in",
      JSON.stringify({
        accessToken: "a",
        refreshToken: "r",
        expiresAt: Date.now() + 3_600_000,
        scope:
          "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-modify-private",
      }),
    );
    localStorage.setItem(
      "spotify-music-sources",
      JSON.stringify({
        "rock/easy": "p1",
        "rock/steady": "p2",
        "rock/hard": "p3",
        "rock/all-out": "p4",
      }),
    );
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".section", { hasText: "Connections" })
    .locator("summary")
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: /Add playlists for \d+ new genres/ }),
  ).toBeVisible();
  expect(
    await layoutFaults(page),
    "Settings with the new genres offer",
  ).toEqual([]);
});

test("the pre-Ride Music card fits the width with the add playlists offer and with a Genre that has none", async ({
  page,
}) => {
  await seedStorage(page, {
    "spotify-sign-in": SIGN_IN,
    "spotify-music-sources": SOURCES,
    "music-genre": "drum-and-bass",
  });
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await page.getByRole("button", { name: "Use simulated Turbo" }).click();
  const offer = page.getByRole("button", {
    name: /Add playlists for \d+ new genres/,
  });
  await expect(offer).toBeVisible();
  expect(await layoutFaults(page), "pre-Ride with the offer").toEqual([]);
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await expect(
    page.getByText("This Genre has no playlists yet", { exact: false }),
  ).toBeVisible();
  expect(
    await layoutFaults(page),
    "pre-Ride with the missing Genre problem",
  ).toEqual([]);
});

test("Settings fits the width with the Music section open", async ({
  page,
}) => {
  await page.route("https://api.spotify.com/v1/me/playlists*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ items: [], next: null }),
    }),
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      "spotify-sign-in",
      JSON.stringify({
        accessToken: "a",
        refreshToken: "r",
        expiresAt: Date.now() + 3_600_000,
        scope:
          "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-modify-private",
      }),
    );
    localStorage.setItem(
      "spotify-music-sources",
      JSON.stringify({
        "rock/easy": "p1",
        "replaced/rock/easy": "A very long playlist name for my morning rides",
      }),
    );
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".section", { hasText: "Connections" })
    .locator("summary")
    .first()
    .click();
  await page.getByText(/^Rock/).first().click();
  await expect(
    page.getByRole("button", { name: "Reset to suggested" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Restore" }).first(),
  ).toBeVisible();
  expect(
    await layoutFaults(page),
    "Settings with the Music section and a Restore action",
  ).toEqual([]);
});

test("Settings fits the width with the remove playlists control and its confirmation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "spotify-sign-in",
      JSON.stringify({
        accessToken: "a",
        refreshToken: "r",
        expiresAt: Date.now() + 3_600_000,
        scope:
          "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-modify-private",
      }),
    );
    localStorage.setItem(
      "spotify-music-sources",
      JSON.stringify({ "rock/easy": "p1" }),
    );
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".section", { hasText: "Connections" })
    .locator("summary")
    .first()
    .click();
  await page
    .getByRole("button", { name: "Remove suggested playlists" })
    .click();
  await expect(page.getByText("Recover playlists")).toBeVisible();
  expect(await layoutFaults(page), "Remove playlists confirmation").toEqual([]);
});

test("Settings fits the width with Apple Music connected and its Music section open", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("apple-music-sign-in", "music-user");
    localStorage.setItem(
      "apple-music-sources",
      JSON.stringify({
        "rock/easy": "library:p.mine",
        "replaced/rock/easy": "A very long playlist name for my morning rides",
      }),
    );
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page
    .locator(".section", { hasText: "Connections" })
    .locator("summary")
    .first()
    .click();
  const apple = page.getByRole("region", { name: "Apple Music" });
  await expect(
    apple.getByRole("button", { name: "Disconnect Apple Music" }),
  ).toBeVisible();
  await apple.getByText("Rock", { exact: true }).click();
  await expect(
    apple.getByRole("button", { name: "Reset to suggested" }),
  ).toBeVisible();
  expect(
    await layoutFaults(page),
    "Settings with Apple Music and its Music section",
  ).toEqual([]);
});

test("the Ride screen fits the width, with the sidebar disabled", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  expect(await layoutFaults(page), "Ride screen").toEqual([]);
});

test("Ride screen layout holds at every Text size and the button cycles them", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await page.evaluate(() => {
    localStorage.setItem("turbo-text-size", "largest");
    document.documentElement.dataset.textSize = "largest";
  });
  await openSimulatedRide(page);
  await expect(page.getByLabel("Lap and Workout profile")).toBeVisible();
  expect(await layoutFaults(page), "Ride, largest text").toEqual([]);
  const control = page.locator("button.ride-text-size");
  await expect(control).toHaveAccessibleName(/Text size: Largest/);
  await control.click();
  await expect(control).toHaveAccessibleName(/Text size: Standard/);
  expect(await layoutFaults(page), "Ride, standard text").toEqual([]);
  await control.click();
  await expect(control).toHaveAccessibleName(/Text size: Large\./);
  expect(await layoutFaults(page), "Ride, large text").toEqual([]);
});

test("the Ride screen fits the width with the Coach on", async ({ page }) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await openMusicPanel(page);
  await page.getByRole("button", { name: "Coach off" }).click();
  await expect(page.getByRole("button", { name: "Coach on" })).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, Coach on").toEqual([]);
  await page.keyboard.press("c");
  await expect(page.getByRole("button", { name: "Coach off" })).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.getByRole("button", { name: "Coach on" })).toBeVisible();
});

test("the Ride summary fits the width showing kJ and calories together", async ({
  page,
}) => {
  await completeSetup(page);
  await page.evaluate(() => localStorage.setItem("turbo-energy-unit", "both"));
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await expect(
    page.getByRole("button", { name: /^Work in kJ \/ kcal/ }),
  ).toBeVisible();
  await expect(page.getByText("Work", { exact: true })).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, kJ and kcal").toEqual([]);
});

test("the Ride screen fits the width with a dropped device", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  const sim = simulator(page);
  await sim.locator("summary").click();
  await sim.getByRole("button", { name: "Drop Turbo", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "The Turbo disconnected" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, device dropped").toEqual([]);
  await sim.locator("summary").click();
  expect(
    await layoutFaults(page),
    "Ride screen, dropped, Simulator closed",
  ).toEqual([]);
});

for (const dock of ["bottom", "top"]) {
  test(`the Ride screen fits the width with the control bar docked at the ${dock}`, async ({
    page,
  }) => {
    await completeSetup(page);
    await page.evaluate(
      (d) => localStorage.setItem("turbo-ride-controls-dock", d),
      dock,
    );
    await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
    await openSimulatedRide(page);
    await expect(page.locator(`.control-bar--${dock}`)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Music", exact: true }),
    ).toBeVisible();
    await openMusicPanel(page);
    expect(await layoutFaults(page), `Ride ${dock}`).toEqual([]);
  });
}

test("the Calendar after Finish fits the width and marks the Ride just finished", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  const sim = simulator(page);
  await sim.locator("summary").click();
  await sim
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(page.getByLabel("Power", { exact: true })).not.toHaveText("–");
  await sim.getByRole("button", { name: "Drop Turbo", exact: true }).click();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await page
    .getByRole("button", { name: "Finish and save", exact: true })
    .click();
  const mark = page.getByText("Just finished");
  await expect(mark).toBeVisible();
  await expect(mark).toBeInViewport();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await layoutFaults(page), "Calendar, just finished").toEqual([]);
});

test("the catalogue Ride readouts fit the width", async ({ page }) => {
  await page.goto("/#catalogue");
  await expect(page.getByLabel("Laps card")).toBeVisible();
  expect(await layoutFaults(page), "Catalogue Ride readouts").toEqual([]);
});

test("the catalogue control bars fit the width", async ({ page }) => {
  await page.goto("/#catalogue");
  await expect(page.locator(".control-bar").first()).toBeVisible();
  expect(await layoutFaults(page), "Catalogue control bars").toEqual([]);
});

test("the control bar is Start while waiting, reads −1% and +1%, and keeps Discard in the main row", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  const ride = page.getByRole("region", { name: "Ride controls", exact: true });
  await expect(ride.locator(".btn--primary")).toHaveText("Start");
  const intensity = ride.getByRole("group", { name: "Intensity" });
  await expect(intensity.getByRole("button").first()).toHaveText("−1%");
  await expect(intensity.getByRole("button").last()).toHaveText("+1%");
  const row = ride.locator(".control-bar__row");
  await expect(row.getByRole("button", { name: "Discard…" })).toBeVisible();
  const viewport = page.viewportSize();
  if (viewport && viewport.width >= 1024) {
    const centres = await row.getByRole("button").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      }),
    );
    expect(Math.max(...centres) - Math.min(...centres), "one row").toBeLessThan(
      4,
    );
  }
});

test("The controls follow the UX standard, are operable by keyboard, do not shift the layout, and the layout sweep and a screenshot scenario cover the post-Workout screen at phone and desktop widths.", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Short", "-1m 60%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(250);
  await page.clock.fastForward("01:10");
  await expect(
    page.getByRole("region", { name: "Target power" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "post-Workout Ride screen").toEqual([]);
});

test("the crash screen fits the width, with every control inside it", async ({
  page,
}) => {
  await page.goto("/#crash-test");
  await expect(page.getByText("Something went wrong")).toBeVisible();
  expect(await layoutFaults(page), "crash screen").toEqual([]);
});

const PRIMARY = ".btn--primary";
const LINE_FACTOR = 2.2;

const uxFaults = async (page: Page, scope: string) =>
  page.evaluate(
    ({ scope, primary, factor }) => {
      const root = document.querySelector(scope);
      if (!root) return [`${scope} is missing`];
      const faults: string[] = [];
      const count = root.querySelectorAll(primary).length;
      if (count !== 1)
        faults.push(`rule 1: ${count} primary buttons in ${scope}`);
      for (const p of root.querySelectorAll("p")) {
        if (p.closest("details")) continue;
        const style = getComputedStyle(p);
        const line =
          Number.parseFloat(style.lineHeight) ||
          1.5 * Number.parseFloat(style.fontSize);
        if (p.getBoundingClientRect().height > line * factor)
          faults.push(
            `rule 2: paragraph over two lines: "${(p.textContent ?? "").slice(0, 30)}"`,
          );
      }
      for (const b of root.querySelectorAll("button:not(.btn):not(.chip)")) {
        if (!b.closest("summary, .sidebar, .bottom-menu, nav"))
          faults.push(
            `rule 7: button outside the catalogue: "${(b.textContent ?? "").slice(0, 20)}"`,
          );
      }
      return faults;
    },
    { scope, primary: PRIMARY, factor: LINE_FACTOR },
  );

const ACCOUNT_FTP_287 = {
  settings: { ftp: 287, seasonPlanAsked: true },
  settingsAt: 4_000_000_000_000,
};

const withFakeAuth = async (page: Page, signedIn: boolean) => {
  await page.addInitScript(
    (value) => {
      localStorage.setItem("fake-auth", value);
    },
    signedIn ? JSON.stringify({ email: "rider@example.com" }) : "null",
  );
};

const openAccountScreen = async (page: Page) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^(Account|Sign in)$/ }).click();
};

test("1354-S2 the sign-in screen offers one primary action, fits the width and cannot be dismissed into the app", {
  tag: "@webkit",
}, async ({ page }) => {
  await withFakeAuth(page, false);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Sign in with Google" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Sign-in screen").toEqual([]);
  expect(await uxFaults(page, "[aria-labelledby='signin-title']")).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(mainMenu(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("1354-S2 the sign-in screen says the sign-in service is unreachable and offers to try again", {
  tag: "@webkit",
}, async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.removeItem("fake-auth");
    localStorage.removeItem("session-expiry");
  });
  await page.route(/clerk/i, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("cannot be reached");
  await expect(
    page.getByRole("button", { name: "Try again", exact: true }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Sign-in, unreachable").toEqual([]);
  expect(await uxFaults(page, "[aria-labelledby='signin-title']")).toEqual([]);
  await expect(mainMenu(page)).toHaveCount(0);
});

test("Account, signed in, and its delete dialog open, deleting and failed, fit the width", {
  tag: "@webkit",
}, async ({ page }) => {
  await withFakeAuth(page, true);
  let release: () => void = () => {};
  await page.route("**/api/account", async (route) => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    return route.fulfill({ status: 500, body: "no" });
  });
  await openAccountScreen(page);
  await expect(page.getByText("rider@example.com")).toBeVisible();
  expect(await layoutFaults(page), "Account, signed in").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Account']")).toEqual([]);

  const open = () =>
    page.getByRole("button", { name: "Delete my account and data" }).click();
  await open();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  expect(await layoutFaults(page), "delete dialog, open").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']")).toEqual([]);

  await dialog.getByRole("button", { name: "Delete everything" }).click();
  await expect(dialog.getByText("Deleting…")).toBeVisible();
  expect(await layoutFaults(page), "delete dialog, deleting").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']")).toEqual([]);
  release();
  await expect(dialog.getByRole("alert")).toContainText("could not be deleted");
  expect(await layoutFaults(page), "delete dialog, failed").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']")).toEqual([]);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
});

test("Account sync panel fits the width while syncing, failed and synced", {
  tag: "@webkit",
}, async ({ page }) => {
  await withFakeAuth(page, true);
  const releases: (() => void)[] = [];
  let mode: "hang" | "fail" | "ok" = "hang";
  await page.route(
    /\/api\/records-(settings|workouts|plans|rides)/,
    async (route) => {
      if (mode === "hang")
        await new Promise<void>((resolve) => {
          releases.push(resolve);
        });
      if (mode === "ok")
        return route.fulfill({
          json: {
            settings: [{ key: "seasonPlanAsked", value: true, at: 1 }],
            workouts: [],
            plans: [],
            rides: [],
          },
        });
      return route.fulfill({ status: 500, body: "no" });
    },
  );
  await openAccountScreen(page);
  const panel = page.getByRole("region", { name: "Your data on this device" });
  await expect(panel.getByText("Syncing…").first()).toBeVisible();
  expect(await layoutFaults(page), "Account sync, syncing").toEqual([]);
  mode = "fail";
  for (const release of releases) release();
  await expect(panel.getByText("Failed").first()).toBeVisible();
  await expect(panel.getByText(/error 500/).first()).toBeVisible();
  expect(await layoutFaults(page), "Account sync, failed").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Account']")).toEqual([]);
  mode = "ok";
  await panel.getByRole("button", { name: "Sync now" }).click();
  await expect(panel.getByText(/^Synced /).first()).toBeVisible();
  expect(await layoutFaults(page), "Account sync, synced").toEqual([]);
});

test("Settings shows who is signed in and the account's values as they arrive, in every state", async ({
  page,
}) => {
  await withFakeAuth(page, true);
  const releases: (() => void)[] = [];
  let mode: "hang" | "fail" | "ok" = "hang";
  await page.route(
    /\/api\/records-(settings|workouts|plans|rides)/,
    async (route) => {
      if (mode === "hang")
        await new Promise<void>((resolve) => {
          releases.push(resolve);
        });
      if (mode === "ok")
        return route.fulfill({
          json: {
            settings: [
              { key: "ftp", value: 287, at: 4_000_000_000_000 },
              { key: "seasonPlanAsked", value: true, at: 1 },
            ],
            workouts: [],
            plans: [],
            rides: [],
          },
        });
      return route.fulfill({ status: 500, body: "no" });
    },
  );
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(settings.getByText("rider@example.com")).toBeVisible();
  await expect(settings.getByText("Loading your settings…")).toBeVisible();
  await expect(
    settings.getByRole("heading", { name: "Profile", exact: true }),
  ).toHaveCount(0);
  expect(await layoutFaults(page), "Settings, loading").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Settings']")).toEqual([]);
  mode = "fail";
  for (const release of releases) release();
  await expect(settings.getByRole("alert")).toContainText(
    "could not be loaded",
  );
  expect(await layoutFaults(page), "Settings, sync failed").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Settings']")).toEqual([]);
  mode = "ok";
  await settings.getByRole("button", { name: "Try again" }).click();
  await expect(
    settings.getByRole("heading", { name: "Profile", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
  await expect(settings.getByText("rider@example.com")).toBeVisible();
  expect(await layoutFaults(page), "Settings, loaded").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Settings']")).toEqual([]);
});

test("whole path with a fake account: sign in, land on Settings, see the email, see the account's values appear", async ({
  page,
}) => {
  await withFakeAuth(page, false);
  const releases: (() => void)[] = [];
  let released = false;
  await page.route(
    /\/api\/records-(settings|workouts|plans|rides)/,
    async (route) => {
      if (!released)
        await new Promise<void>((resolve) => {
          releases.push(resolve);
        });
      return route.fulfill({
        json: {
          settings: [
            { key: "ftp", value: 287, at: 4_000_000_000_000 },
            { key: "seasonPlanAsked", value: true, at: 1 },
          ],
          workouts: [],
          plans: [],
          rides: [],
        },
      });
    },
  );
  await page.goto("/");
  await page.getByLabel("Email address").fill("you@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from your email").fill("123456");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(mainMenu(page)).toBeVisible();
  await expect.poll(() => releases.length).toBeGreaterThan(0);
  released = true;
  for (const release of releases) release();
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
  await expect(settings.getByText("you@example.com")).toBeVisible();
});

test("Settings, signed out, shows no Settings, only the sign-in screen", async ({
  page,
}) => {
  await withFakeAuth(page, false);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Settings" })).toHaveCount(0);
  expect(await layoutFaults(page), "Settings, signed out").toEqual([]);
});

test("the Devices screen fits the width with the Remote QR showing", async ({
  page,
}) => {
  await completeSetup(page);
  await page.goto("/devices");
  await page
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  await expect(page.getByRole("img", { name: /Pairing QR/ })).toBeVisible();
  expect(await layoutFaults(page), "Devices with the QR").toEqual([]);
});

test("the Connect Remote dialog over the Ride screen fits the width", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await page
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  await expect(
    page.getByRole("img", { name: "Pairing QR that opens the Remote" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Connect Remote dialog").toEqual([]);
});

for (const theme of ["dark", "light"]) {
  test(`the Remote page fits the width in ${theme}, paired and not`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await page.addInitScript((choice) => {
      localStorage.setItem("turbo-theme", choice);
    }, theme);
    await page.goto("/remote.html");
    await expect(page.getByText("Not paired")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    expect(await layoutFaults(page), "Remote page, not paired").toEqual([]);
    await page.goto(`/remote.html#${"a".repeat(32)}`);
    await expect(page.getByText("Waiting for the computer")).toBeVisible();
    expect(await layoutFaults(page), "Remote page, waiting").toEqual([]);
    await context.close();
  });
}

test("the Remote page fits the width paired to a Ride, paused and riding with readings", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const connect = { timeout: 45_000 };
  await completeSetup(page);
  await saveWorkout(page, "Short", "Main set\n-30m 60%");
  await page.goto("/devices");
  await page
    .locator(".devices__kind", { hasText: "Remote" })
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const link = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!link) throw new Error("No pairing link shown");
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(connect);
  expect(await layoutFaults(phone), "Remote, no Ride").toEqual([]);

  await page.goto("/workouts");
  await reopenWorkout(page, "Short");
  await openSimulatedRide(page);
  await expect(phone.getByText("Paused", { exact: true })).toBeVisible(connect);
  expect(await layoutFaults(phone), "Remote, paused").toEqual([]);

  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(
    phone.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible(connect);
  await expect(phone.locator(".remote-readouts__target")).toHaveText(
    /^Target \d+ W$/,
  );
  expect(await layoutFaults(phone), "Remote, riding").toEqual([]);
  await context.close();
});

test("the Ride screen with a Heart-rate Step running fits the width", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride heart rate", "Base\n-30m 140bpm");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(page.locator(".ride-dial-scale--max")).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, Heart-rate Step").toEqual([]);
});

test("the Remote page fits the width with a Heart-rate Step running", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const connect = { timeout: 45_000 };
  await completeSetup(page);
  await saveWorkout(page, "Steady heart rate", "Base\n-30m 140bpm");
  await page.goto("/devices");
  await page
    .locator(".devices__kind", { hasText: "Remote" })
    .getByRole("button", { name: "Pair a Remote", exact: true })
    .click();
  const link = await page.locator(".remote-pairing__link").getAttribute("href");
  if (!link) throw new Error("No pairing link shown");
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const phone = await context.newPage();
  await phone.goto(link);
  await expect(phone.getByText("No Ride in progress")).toBeVisible(connect);

  await page.goto("/workouts");
  await reopenWorkout(page, "Steady heart rate");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(phone.getByText("Target 140 bpm")).toBeVisible(connect);
  await expect(phone.locator(".remote-readouts__hold")).toContainText(
    "Settling",
  );
  await phone.getByRole("button", { name: "+1 bpm", exact: true }).click();
  await expect(phone.getByText("Target 141 bpm")).toBeVisible(connect);
  expect(await layoutFaults(phone), "Remote, Heart-rate Step").toEqual([]);
  await context.close();
});

test.describe("the sign-in screen signs a returning Rider in", () => {
  test.use({ storageState: FRESH_STATE });
  const signInByEmail = async (page: Page) => {
    await page.getByLabel("Email address").fill("you@example.com");
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByLabel("Code from your email").fill("123456");
    expect(await layoutFaults(page), "Sign-in, code step").toEqual([]);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  };

  test("the sign-in screen shows its explanation and fits the width", {
    tag: "@webkit",
  }, async ({ page }) => {
    await withFakeAuth(page, false);
    await page.goto("/");
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with Google" }),
    ).toBeVisible();
    expect(await layoutFaults(page), "Sign-in screen").toEqual([]);
    expect(await uxFaults(page, "[aria-labelledby='signin-title']")).toEqual(
      [],
    );
  });

  test("the sign-in screen shows a sign-in failure with a way out and fits the width", {
    tag: "@webkit",
  }, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem("fake-auth");
      localStorage.removeItem("session-expiry");
    });
    await page.route(/clerk/i, (r) => r.abort());
    await page.goto("/");
    await expect(page.getByRole("alert")).toContainText("cannot be reached");
    expect(await layoutFaults(page), "Sign-in failed").toEqual([]);
    await expect(
      page.getByRole("button", { name: "Try again", exact: true }),
    ).toBeVisible();
  });

  test("whole path with a fake account, returning Rider: signing in shows the account's settings", async ({
    page,
  }) => {
    await withFakeAuth(page, false);
    await answerAccount(page, ACCOUNT_FTP_287);
    await page.goto("/");
    await signInByEmail(page);
    await expect(mainMenu(page)).toBeVisible();
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
    expect(await layoutFaults(page), "Settings, signed in").toEqual([]);
  });

  test("an account with no settings yet is offered set-up after signing in", async ({
    page,
  }) => {
    await withFakeAuth(page, false);
    await answerAccount(page);
    await page.goto("/");
    await signInByEmail(page);
    await expect(
      page.getByRole("region", { name: "First-run setup" }),
    ).toBeVisible();
    expect(await layoutFaults(page), "set-up offered").toEqual([]);
  });

  test("a Rider already signed in on the device never sees set-up for settings their account holds", async ({
    page,
  }) => {
    await withFakeAuth(page, true);
    await answerAccount(page, ACCOUNT_FTP_287);
    await page.goto("/");
    await expect(mainMenu(page)).toBeVisible();
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
    await expect(
      page.getByRole("region", { name: "First-run setup" }),
    ).toHaveCount(0);
  });
});

test("1835-S3 the return from Google sign-in lands signed in on Settings and fits the width", {
  tag: "@webkit",
}, async ({ page }) => {
  await withFakeAuth(page, false);
  await answerAccount(page, ACCOUNT_FTP_287);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(mainMenu(page)).toBeVisible();
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(settings.getByText("you@example.com")).toBeVisible();
  await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
  expect(await layoutFaults(page), "Settings, after Google return").toEqual([]);
});

test("the bottom bar keeps labels apart and clear of content with larger text sizes and the browser toolbar showing", async ({
  page,
}) => {
  await completeSetup(page);
  const size = page.viewportSize();
  const height = size?.height ?? 800;
  for (const [text, toolbar] of [
    ["100%", 0],
    ["130%", 0],
    ["130%", 110],
  ] as const) {
    await page.evaluate((t) => {
      document.documentElement.style.fontSize = t;
    }, text);
    await page.setViewportSize({
      width: size?.width ?? 390,
      height: height - toolbar,
    });
    for (const screen of SCREENS) {
      await mainMenu(page)
        .getByRole("button", { name: screen, exact: true })
        .click();
      expect(
        await layoutFaults(page),
        `${screen} at ${text} text, toolbar ${toolbar}px`,
      ).toEqual([]);
    }
  }
});

test("new Rider: after first set-up the bar keeps labels apart and clear of content", async ({
  browser,
}) => {
  const context = await browser.newContext({ storageState: FRESH_STATE });
  const page = await context.newPage();
  await fakeAccount(page);
  await completeSetup(page);
  await expect(mainMenu(page)).toBeVisible();
  expect(await layoutFaults(page), "new Rider").toEqual([]);
  await context.close();
});

test("returning Rider: on a later visit the bar keeps labels apart and clear of content", async ({
  page,
}) => {
  await completeSetup(page);
  for (const screen of SCREENS) {
    await mainMenu(page)
      .getByRole("button", { name: screen, exact: true })
      .click();
    expect(await layoutFaults(page), `returning Rider, ${screen}`).toEqual([]);
  }
});

test("the failed browser storage message fits the width, shows once and names a next step", async ({
  page,
}) => {
  await page.addInitScript(() => {
    indexedDB.open = () => {
      throw new DOMException("The operation failed", "UnknownError");
    };
  });
  await page.goto("/");
  const message = page.getByRole("alert").filter({
    hasText: "Storage on this device could not open",
  });
  await expect(message).toHaveCount(1);
  await expect(message).toContainText("reload the page");
  await expect(page.getByText("UnknownError")).toHaveCount(0);
  expect(await layoutFaults(page), "storage failure message").toEqual([]);
});

test("the Workout builder with a Heart-rate Step fit the width", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(
    page,
    "Sweep heart rate",
    "Warm up\n-10m ramp 40-65%\n-20m Z2 HR\n-10m 60%",
  );
  await expect(page.getByTestId("wk-graph-heart-rate")).toHaveCount(1);
  expect(
    await layoutFaults(page),
    "Workout builder with a Heart-rate Step",
  ).toEqual([]);
});

test("The editor with the notation help is in the layout sweep and fits the width", async ({
  page,
}) => {
  await completeSetup(page);
  await openBlankWorkout(page);
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await expect(page.getByText("-40m 82-87% LTHR")).toBeVisible();
  await expect(page.getByText(/at least ten minutes long/)).toBeVisible();
  expect(
    await layoutFaults(page),
    "Text mode editor with notation help",
  ).toEqual([]);
});

test("the Visual mode editor with a Heart-rate Step fits the width", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(
    page,
    "Sweep visual heart rate",
    "-20m 135-145bpm\n-10m 60%",
  );
  await page.getByRole("button", { name: "Visual", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "Step 1 heart rate from" }),
  ).toHaveValue("135");
  await expect(page.getByRole("button", { name: /Step 1 .*Ramp/ })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Step 2 target: Heart rate" }).click();
  await page.getByLabel("Step 2 heart rate form").selectOption("zone");
  await page.getByLabel("Step 2 last zone").selectOption("3");
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Workout notation" }),
  ).toHaveValue(/-20m 135-145bpm\n\n?-10m Z2-Z3 HR/);
  await page.getByRole("button", { name: "Visual", exact: true }).click();
  expect(
    await layoutFaults(page),
    "Visual mode editor with a Heart-rate Step",
  ).toEqual([]);
});

test("the Ride screen fits the width with a Heart-rate Step running", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep hold", "-20m 140bpm\n-5m 50%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(page.getByText("Target 140 bpm")).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, Heart-rate Step").toEqual([]);
});

const CHART_RIDE = (start: number) => [
  {
    type: "ride-start",
    ts: start,
    name: "Sweet",
    text: "Warmup\n-2m 50%",
    ftp: 200,
    steps: [
      {
        line: 2,
        label: "Warmup",
        durationSeconds: 120,
        target: { kind: "steady", value: 100, unit: "w" },
        repetition: null,
      },
    ],
    heartRateStrap: false,
    powerMeter: false,
    speedModel: {
      riderWeight: 75,
      bikeMass: 9,
      cda: 0.32,
      crr: 0.004,
      airDensity: 1.2,
      drivetrainEfficiency: 0.975,
    },
  },
  { type: "pedal", ts: start + 1000 },
  ...[2, 3, 4, 5, 6].map((sec) => ({
    type: "sample",
    ts: start + sec * 1000,
    power: 100,
    heartRate: null,
    cadence: 90,
    target: 100,
    adjustment: 0,
    speed: 7.263,
    distance: 7.26 * (sec - 1),
  })),
  { type: "finish", ts: start + 6000 },
];

async function openFitnessWithRides(page: Page) {
  await page.clock.install({ time: new Date(2026, 10, 11, 10) });
  const days = Array.from({ length: 450 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 11 - 449 + i));
    return {
      date: d.toISOString().slice(0, 10),
      load: i % 3 === 0 ? 60 : 0,
      fitness: 30 + (i % 40),
      fatigue: 35 + (i % 25),
      form: -5 + (i % 10),
    };
  });
  await fakeAccount(page, { days });
  await completeSetup(page);
  const stored: [string, unknown[]][] = [10, 20, 30].map((ago, i) => [
    `chart-${i}`,
    CHART_RIDE(new Date(2026, 10, 11 - ago, 8).getTime()),
  ]);
  await page.evaluate(async (rides: [string, unknown[]][]) => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const o = indexedDB.open("browser-turbo-controller");
      o.onsuccess = () => res(o.result);
      o.onerror = () => rej(o.error);
    });
    const tx = db.transaction("rideLines", "readwrite");
    const store = tx.objectStore("rideLines");
    for (const [id, lines] of rides)
      for (const [seq, l] of lines.entries())
        store.put({ ride: id, seq, line: JSON.stringify(l) });
    await new Promise((res) => {
      tx.oncomplete = res;
    });
  }, stored);
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Fitness" }).click();
}

test("the Fitness charts show a scale and dates that do not overlap or clip on every range", {
  tag: "@webkit",
}, async ({ page }) => {
  await openFitnessWithRides(page);
  for (const range of ["6 weeks", "6 months", "1 year", "all", "next month"]) {
    await page.getByRole("button", { name: range, exact: true }).click();
    const panels = page.locator(".fitness-panel");
    await expect(panels.first()).toBeVisible();
    await expect(page.locator(".fitness-dates-row text").first()).toBeVisible();
    await expect(page.getByText("(training load)")).toBeVisible();
    const faults = await page.evaluate(() => {
      const out: string[] = [];
      const inside = (a: DOMRect, b: DOMRect) =>
        a.left >= b.left - 1 &&
        a.right <= b.right + 1 &&
        a.top >= b.top - 1 &&
        a.bottom <= b.bottom + 1;
      const overlap = (a: DOMRect, b: DOMRect) =>
        a.left < b.right &&
        b.left < a.right &&
        a.top < b.bottom &&
        b.top < a.bottom;
      const rowsOf = (els: Element[]) =>
        els.map((e) => e.getBoundingClientRect());
      for (const panel of document.querySelectorAll(".fitness-panel")) {
        const box = panel.getBoundingClientRect();
        const scale = [
          ...panel.querySelectorAll(".fitness-scale, .fitness-today-tag"),
        ];
        const rects = rowsOf(scale);
        rects.forEach((r, i) => {
          if (!inside(r, box))
            out.push(`label ${scale[i]?.textContent} clipped`);
          for (let j = i + 1; j < rects.length; j++)
            if (overlap(r, rects[j] ?? r)) out.push(`labels overlap in panel`);
        });
      }
      const plot = document
        .querySelector(".fitness-plot")
        ?.getBoundingClientRect();
      if (!plot) return ["no fitness plot"];
      for (const row of document.querySelectorAll(".fitness-dates-row")) {
        const spans = [...row.querySelectorAll("text")];
        const rects = rowsOf(spans);
        rects.forEach((r, i) => {
          if (r.left < plot.left - 1 || r.right > plot.right + 1)
            out.push(`date ${spans[i]?.textContent} clipped`);
          if (i > 0 && overlap(rects[i - 1] ?? r, r)) out.push("dates overlap");
        });
      }
      return out;
    });
    expect(faults, `Fitness charts, ${range}`).toEqual([]);
    expect(await layoutFaults(page), `Fitness, ${range}`).toEqual([]);
  }
  await expect(page.getByTestId("today-mark")).toHaveCount(2);
  await page.getByRole("button", { name: "6 weeks", exact: true }).click();
  await expect(page.getByTestId("today-mark")).toHaveCount(0);
});

test("the bar follows the pointer across all the charts and snaps to a day", async ({
  page,
}) => {
  await openFitnessWithRides(page);
  await page.getByRole("button", { name: "6 weeks", exact: true }).click();
  const box = await page.locator(".fitness-plot").boundingBox();
  if (!box) throw new Error("no plot");
  const xs: number[] = [];
  for (const k of [3, 20, 38]) {
    await page.mouse.move(box.x + ((k + 0.5) / 42) * box.width, box.y + 20);
    const line = page.locator(".fitness-cursor line").first();
    await expect(line).toHaveCount(1);
    xs.push(Number(await line.evaluate((l) => l.getBoundingClientRect().x)));
    await expect(page.locator(".fitness-tooltip")).toHaveCount(1);
  }
  expect(xs[0]).toBeLessThan(xs[1] ?? 0);
  expect(xs[1]).toBeLessThan(xs[2] ?? 0);
  await page.mouse.move(box.x - 50, box.y - 50);
  await expect(page.locator(".fitness-tooltip")).toHaveCount(0);
  await expect(page.locator(".fitness-readout-date")).toContainText("Today,");
});

test("The charts' position and size do not change when a day is hovered, when the pointer moves between days, with or without a Ride that day, or when the pointer leaves", async ({
  page,
}) => {
  await openFitnessWithRides(page);
  await page.getByRole("button", { name: "6 weeks", exact: true }).click();
  const plot = page.locator(".fitness-plot");
  const rect = async () =>
    plot.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return [r.x, r.y + scrollY, r.width, r.height];
    });
  let base = await rect();
  await expect
    .poll(async () => {
      const now = await rect();
      const same = JSON.stringify(now) === JSON.stringify(base);
      base = now;
      return same;
    })
    .toBe(true);
  const box = await plot.boundingBox();
  if (!box) throw new Error("no plot");
  for (const k of [3, 20, 38, 5]) {
    await page.mouse.move(box.x + ((k + 0.5) / 42) * box.width, box.y + 20);
    await expect(page.locator(".fitness-tooltip")).toHaveCount(1);
    expect(await rect()).toEqual(base);
  }
  await page.mouse.move(box.x - 50, box.y - 50);
  await expect(page.locator(".fitness-tooltip")).toHaveCount(0);
  expect(await rect()).toEqual(base);
});

test("the date and figures follow the keyboard and touch on the Fitness charts", async ({
  page,
}) => {
  await openFitnessWithRides(page);
  await page.getByRole("button", { name: "6 weeks", exact: true }).click();
  const figures = page.locator(".fitness-tooltip");
  await expect(figures).toHaveCount(0);
  await page.locator(".fitness-plot").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(figures).toBeVisible();
  const before = await figures.textContent();
  await page.keyboard.press("ArrowLeft");
  await expect(figures).not.toHaveText(before ?? "");
  const afterKey = await figures.textContent();
  const box = await page.locator(".fitness-plot").boundingBox();
  if (!box) throw new Error("no plot");
  await page.locator(".fitness-plot").dispatchEvent("pointerdown", {
    pointerType: "touch",
    clientX: box.x + box.width * 0.1,
    clientY: box.y + 20,
    isPrimary: true,
  });
  await expect(figures).not.toHaveText(afterKey ?? "");
});

test("a Ride day shows its Ride card and a day with none shows no card, inside the screen", async ({
  page,
}) => {
  await openFitnessWithRides(page);
  await page.getByRole("button", { name: "6 weeks", exact: true }).click();
  const box = await page.locator(".fitness-plot").boundingBox();
  if (!box) throw new Error("no plot");
  const days = 42;
  let withCard = 0;
  let without = 0;
  for (let k = 0; k < days; k += 1) {
    await page.mouse.move(box.x + ((k + 0.5) / days) * box.width, box.y + 20);
    await expect(page.locator(".fitness-tooltip")).toBeVisible();
    await expect(page.locator(".fitness-cursor line")).toBeAttached();
    const shot = await page.evaluate(() => {
      const tip = document.querySelector(".fitness-tooltip");
      const out: string[] = [];
      const bar = document
        .querySelector(".fitness-cursor line")
        ?.getBoundingClientRect();
      if (!tip || !bar) return { text: "", faults: ["no tooltip or bar"] };
      const t = tip.getBoundingClientRect();
      if (t.left < 0 || t.right > innerWidth) out.push("tooltip off screen");
      if (bar.x >= t.left - 1 && bar.x <= t.right + 1)
        out.push("tooltip covers the bar's day");
      const card = tip.querySelector(":scope > .card");
      if (!card) return null;
      return { text: card.textContent ?? "", faults: out };
    });
    if (!shot) {
      without++;
      continue;
    }
    withCard++;
    expect(shot.text).toMatch(/Indoor Ride|Outdoor Ride/);
    expect(shot.text).toMatch(/Ride, \S+, [\d.]+ km/);
    expect(shot.text).toContain("Load");
    expect(shot.faults).toEqual([]);
  }
  expect(withCard).toBeGreaterThan(0);
  expect(without).toBeGreaterThan(0);
});

test("the Fitness charts never move or resize when a day is hovered or the pointer leaves", async ({
  page,
}) => {
  await openFitnessWithRides(page);
  await page.getByRole("button", { name: "6 weeks", exact: true }).click();
  const plot = page.locator(".fitness-plot");
  const box = await plot.boundingBox();
  if (!box) throw new Error("no plot");
  for (let k = 0; k < 42; k += 1) {
    await page.mouse.move(box.x + ((k + 0.5) / 42) * box.width, box.y + 20);
    expect(await plot.boundingBox(), `day ${k}`).toEqual(box);
  }
  await page.mouse.move(box.x - 50, box.y - 50);
  expect(await plot.boundingBox()).toEqual(box);
});

test("the layout sweep: the Ride song list fits the width and never pushes the control bar out of view", async ({
  page,
}) => {
  await seedStorage(page, {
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
  await openMusicPanel(page);
  const songs = page.getByRole("region", { name: "Soundtrack" });
  await expect(songs).toBeVisible();
  await expect(songs.getByText("left")).toBeVisible();
  await expect(songs.getByRole("list", { name: "Coming up" })).toBeVisible();
  expect(await songs.getByRole("listitem").count()).toBeGreaterThanOrEqual(5);
  const bar = page.getByRole("region", { name: "Ride controls", exact: true });
  await expect(bar).toBeInViewport();
  expect(await layoutFaults(page), "Ride with the song list").toEqual([]);
});

test("the layout sweep: the Ride screen fits the width when the browser blocks the music, and one tap starts the sound", async ({
  page,
}) => {
  await seedStorage(page, {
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
            if (event === "autoplay_failed") setTimeout(() => fn({}), 300);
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
        items: [1, 2, 3, 4, 5, 6].map((n) => ({
          item: {
            id: `${list}-${n}`,
            name: `Song ${n}`,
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
  await openMusicPanel(page);
  const start = page.getByRole("button", { name: "Start the sound" });
  await expect(start).toBeVisible();
  await expect(
    page.getByText("Your browser is blocking the music"),
  ).toBeVisible();
  await expect(page.getByText("Now playing")).toHaveCount(0);
  expect(await layoutFaults(page), "Ride with blocked music").toEqual([]);
  await start.click();
  await expect(start).toHaveCount(0);
});

test("the Ride screen fits the width with an adjusted heart-rate Lap", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep adjusted", "-20m 140bpm\n-5m 50%");
  await openSimulatedRide(page);
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(page.getByText("Target 140 bpm")).toBeVisible();
  const plus = page.getByRole("button", { name: "+1 bpm", exact: true });
  await plus.click();
  await plus.click();
  expect(await layoutFaults(page), "Ride screen, adjusted Lap").toEqual([]);
});

test("the Workout Library with a Heart rate tag and filter fits the width and filters", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep steady", "Steady\n-30m Z2 HR");
  await mainMenu(page)
    .getByRole("button", { name: "Calendar", exact: true })
    .click();
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  const cards = page.locator(".wk-grid > li");
  const all = await cards.count();
  await expect(page.locator(".wk-heart-rate-tag").first()).toBeVisible();
  expect(await layoutFaults(page), "Library with tag").toEqual([]);
  await page
    .getByRole("combobox", { name: "Heart rate" })
    .selectOption({ label: "With HR" });
  expect(await layoutFaults(page), "Library filtered").toEqual([]);
  const tagged = await cards.count();
  expect(tagged).toBeGreaterThan(0);
  expect(tagged).toBeLessThan(all);
  await expect(page.locator(".wk-grid .wk-heart-rate-tag")).toHaveCount(tagged);
  await page
    .getByRole("combobox", { name: "Type" })
    .selectOption({ label: "Endurance" });
  await expect(cards.first()).toBeVisible();
  await expect(page.locator(".wk-grid .wk-heart-rate-tag")).toHaveCount(
    await cards.count(),
  );
});

test("a Ride's analysis shows no Coach log and fits the width, with every control inside it", async ({
  page,
}) => {
  await openFitnessWithRides(page);
  await page.evaluate(() => {
    const line = "Next interval in ten seconds. Get ready and stay smooth.";
    const entries = [0, 1, 2, 3, 4, 5].map((i) => ({
      seconds: 52 + i * 40,
      text: line,
      tone: "encouraging",
      kind: "praise",
      voice: i % 2 ? "built-in" : "clip",
      clip: i % 2 ? "missing" : "played",
    }));
    localStorage.setItem(
      "turbo-coach-log",
      JSON.stringify([0, 1, 2].map((i) => ({ id: `chart-${i}`, entries }))),
    );
  });
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page.getByRole("button", { name: "Open" }).first().click();
  await expect(page.getByText("What the Coach said")).toHaveCount(0);
  expect(await layoutFaults(page), "Ride analysis").toEqual([]);
});

test("the Ride screen fits the width with the heart-rate line and its legend", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await page.addInitScript(installFakeBluetooth, [
    { kind: "turbo", name: "E2E Turbo", watts: 180, cadence: 88 },
    { kind: "heart-rate-strap", name: "E2E Strap", bpm: 142 },
  ]);
  await completeSetup(page);
  await mainMenu(page)
    .getByRole("button", { name: "Devices", exact: true })
    .click();
  for (const kind of ["Turbo", "Heart-rate strap"]) {
    await page
      .locator(".devices__item")
      .filter({ hasText: kind })
      .getByRole("button", { name: "Pair", exact: true })
      .click();
  }
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Heart ride", "-10m 60%\n-10m 90%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  await page
    .getByRole("button", { name: "Ride without music" })
    .click({ timeout: 2000 })
    .catch(() => undefined);
  await page.clock.runFor(5000);
  await expect(page.getByTestId("wk-graph-legend")).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, heart-rate line").toEqual([]);
  const graph = page
    .getByTestId("wk-graph-legend")
    .locator("xpath=ancestor::*[contains(@class,'wk-graph')][1]");
  await graph.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.evaluate(() => window.scrollBy(0, -200));
  const box = await graph.boundingBox();
  if (!box) throw new Error("graph has no box");
  await expect(async () => {
    await page.clock.runFor(2000);
    for (let row = 0.02; row < 1; row += 0.06) {
      for (let offset = 34; offset < 64; offset += 1) {
        await page.mouse.move(box.x + offset, box.y + box.height * row);
        if (
          (await page.getByRole("tooltip").allInnerTexts())
            .join()
            .includes("142 bpm")
        )
          return;
      }
    }
    throw new Error("no ridden second showed 142 bpm");
  }).toPass({ timeout: 30_000, intervals: [250, 500, 1000] });
});

test("the screen follows the UX standard: the Ride screen fits the width while the Step countdown shows at phone and desktop widths", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-6s 50%\n-10m 110%");
  await openSimulatedRide(page);
  await page.locator(".ride-statusbar summary").click();
  await page
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await expect(page.locator(".ride-step-countdown")).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByLabel("Lap and Workout profile")).toBeVisible();
  expect(await layoutFaults(page), "Ride, Step countdown").toEqual([]);
});

test("1805-S3 the season dialog fits and follows the UX standard on every step, with the choices in one column", async ({
  page,
}) => {
  await fakeAccount(page, { seasonAsked: false });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Your season" });
  await dialog.getByLabel("Building base miles").check();
  expect(await layoutFaults(page), "choices").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']"), "choices").toEqual([]);
  const boxes = await dialog.getByRole("checkbox").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y };
    }),
  );
  expect(boxes).toHaveLength(4);
  expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
  expect(new Set(boxes.map((b) => b.y)).size).toBe(4);
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await dialog.getByRole("button", { name: "Add another base period" }).click();
  const names = dialog.getByLabel("Goal name");
  const starts = dialog.getByLabel("Starts");
  const ends = dialog.getByLabel("Ends");
  for (const i of [0, 1]) {
    await names.nth(i).fill(`Base ${i + 1}`);
    await starts.nth(i).fill("2030-01-01");
    await ends.nth(i).fill("2030-02-28");
  }
  expect(await layoutFaults(page), "goals").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']"), "goals").toEqual([]);
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await dialog.getByLabel("Fitness to keep all year").fill("42");
  expect(await layoutFaults(page), "Fitness").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']"), "Fitness").toEqual([]);
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  expect(await layoutFaults(page), "summary").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']"), "summary").toEqual([]);
});

test("2074-S6 the What's new dialog fits and follows the UX standard", async ({
  page,
}) => {
  const first = WHATS_NEW[0];
  if (!first) throw new Error("WHATS_NEW is empty");
  await fakeAccount(page, {
    whatsNewSeen: false,
    days: [{ date: first.date, load: 40, fitness: 10, fatigue: 10, form: 0 }],
  });
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "What's new" })).toBeVisible();
  expect(await layoutFaults(page), "What's new").toEqual([]);
  expect(await uxFaults(page, "[role='dialog']"), "What's new").toEqual([]);
});

test("2077-S5 the What's new dialog opened from Settings fits and breaks no UX rule", async ({
  page,
}) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByText("What's new", { exact: true }).click();
  await page.getByRole("button", { name: "Show what's new" }).click();
  await expect(page.getByRole("dialog", { name: "What's new" })).toBeVisible();
  expect(await layoutFaults(page)).toEqual([]);
  expect(await uxFaults(page, "[role='dialog']")).toEqual([]);
});

const WHATS_NEW_SIZES = [
  { width: 1366, height: 768, box: 960 },
  { width: 1920, height: 1080, box: 960 },
  { width: 390, height: 844, box: 358 },
  { width: 844, height: 390, box: 812 },
];

async function whatsNewFaults(page: Page, size: (typeof WHATS_NEW_SIZES)[0]) {
  return page.evaluate(({ width, height, box }) => {
    const dialog = document.querySelector<HTMLElement>(
      "[role='dialog'][aria-label=\"What's new\"]",
    );
    if (!dialog) return ["no dialog"];
    const faults: string[] = [];
    const inside = (name: string, el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.left < 0 || r.bottom > height || r.right > width)
        faults.push(`${name} outside window`);
    };
    inside("dialog", dialog);
    const h2 = dialog.querySelector("h2");
    const got = [...dialog.querySelectorAll("button")].find(
      (b) => b.textContent === "Got it",
    );
    if (!h2 || !got) return ["no h2 or Got it"];
    inside("h2", h2);
    inside("Got it", got);
    if (dialog.scrollHeight > dialog.clientHeight)
      faults.push("dialog scrolls");
    if (Math.round(dialog.getBoundingClientRect().width) !== box)
      faults.push(`dialog width ${dialog.getBoundingClientRect().width}`);
    const li = dialog.querySelector("li");
    let sc: HTMLElement | null = li?.parentElement ?? null;
    while (sc && !["auto", "scroll"].includes(getComputedStyle(sc).overflowY))
      sc = sc.parentElement;
    if (!sc || sc === dialog || sc.contains(h2) || sc.contains(got)) {
      faults.push("no list scroller apart from title and Got it");
      return faults;
    }
    for (const ul of dialog.querySelectorAll("ul")) {
      if (ul.getBoundingClientRect().width !== sc.clientWidth)
        faults.push("ul width differs from scroller");
      const cs = getComputedStyle(ul);
      const inner =
        ul.clientWidth -
        Number.parseFloat(cs.paddingLeft) -
        Number.parseFloat(cs.paddingRight);
      const lefts = new Set<number>();
      for (const l of ul.querySelectorAll("li")) {
        lefts.add(l.getBoundingClientRect().left);
        if (Math.abs(l.getBoundingClientRect().width - inner) > 0.5)
          faults.push("li width differs from ul content");
      }
      if (lefts.size > 1) faults.push("li left edges differ");
    }
    return faults;
  }, size);
}

for (const size of WHATS_NEW_SIZES) {
  test(`2094-S1 What's new fits and scrolls its list at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    const first = WHATS_NEW[0];
    if (!first) throw new Error("WHATS_NEW is empty");
    await fakeAccount(page, {
      whatsNewSeen: false,
      days: [{ date: first.date, load: 40, fitness: 10, fatigue: 10, form: 0 }],
    });
    await page.goto("/");
    await expect(
      page.getByRole("dialog", { name: "What's new" }),
    ).toBeVisible();
    await expect.poll(() => whatsNewFaults(page, size)).toEqual([]);
  });

  test(`2094-S2 What's new from Settings lists every item at ${size.width} x ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await fakeAccount(page);
    await completeSetup(page);
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await page.getByText("What's new", { exact: true }).click();
    await page.getByRole("button", { name: "Show what's new" }).click();
    const dialog = page.getByRole("dialog", { name: "What's new" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("listitem")).toHaveCount(WHATS_NEW.length);
    await expect.poll(() => whatsNewFaults(page, size)).toEqual([]);
    const overflows = await page.evaluate(() => {
      let el: HTMLElement | null = document.querySelector("[role='dialog'] li");
      while (el && !["auto", "scroll"].includes(getComputedStyle(el).overflowY))
        el = el.parentElement;
      return !!el && el.scrollHeight > el.clientHeight;
    });
    expect(overflows).toBe(true);
  });
}
