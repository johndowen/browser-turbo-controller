import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  FRESH_STATE,
  layoutFaults,
  mainMenu,
  openBlankWorkout,
  openSimulatedRide,
  reopenWorkout,
  saveWorkout,
  simulator,
} from "./helpers";

const SCREENS = ["Workouts", "Calendar", "Fitness", "Devices", "Settings"];

test("every main screen fits the width, with every control inside it", async ({
  page,
}) => {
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

test("the New Workout start-point choice, Help and the Calendar with Plan ahead open fit the width", async ({
  page,
}) => {
  await completeSetup(page);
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

test("Settings fits the width with the Music section open", async ({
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
  await page.getByText("Rock", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Reset to suggested" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Settings with the Music section").toEqual(
    [],
  );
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

test("the Ride screen fits the width with the Laps card hidden", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /^Show \d+ laps$/ }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Ride screen, Laps hidden").toEqual([]);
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
    expect(await layoutFaults(page), `Ride ${dock}`).toEqual([]);
  });
}

test("the finished Ride screen fits the width and shows the Ride saved", async ({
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
  const saved = page.getByRole("region", { name: "Ride saved" });
  await expect(saved).toContainText("Ride saved");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(await layoutFaults(page), "Ride screen, finished").toEqual([]);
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

test("the control bar is Resume while waiting, reads −1% and +1%, and keeps Discard in the main row", async ({
  page,
}) => {
  await completeSetup(page);
  await saveWorkout(page, "Sweep ride", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
  const ride = page.getByRole("region", { name: "Ride controls", exact: true });
  await expect(ride.locator(".btn--primary")).toHaveText("Resume");
  const intensity = ride.getByRole("region", { name: "Intensity" });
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

const withFakeAuth = async (page: Page, signedIn: boolean) => {
  await page.addInitScript(
    (value) => {
      localStorage.setItem("fake-auth", value);
    },
    signedIn ? JSON.stringify({ email: "rider@example.com" }) : "null",
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { userId: "fake-user" } }),
  );
};

const openAccountScreen = async (page: Page) => {
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^(Account|Sign in)$/ }).click();
};

test("Account, signed out, offers one primary action and fits the width", async ({
  page,
}) => {
  await withFakeAuth(page, false);
  await openAccountScreen(page);
  await expect(
    page.getByRole("button", { name: "Sign in with Google" }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Account, sign-in prompt").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Account']")).toEqual([]);
});

test("Account, signed in, and its delete dialog open, deleting and failed, fit the width", async ({
  page,
}) => {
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

test("Account sync panel fits the width while syncing, failed and synced", async ({
  page,
}) => {
  await withFakeAuth(page, true);
  const releases: (() => void)[] = [];
  let mode: "hang" | "fail" | "ok" = "hang";
  await page.route(/\/api\/(settings|workouts|plans|rides)/, async (route) => {
    if (mode === "hang")
      await new Promise<void>((resolve) => {
        releases.push(resolve);
      });
    if (mode === "ok")
      return route.fulfill({
        json: { settings: {}, workouts: [], plans: [], rides: [] },
      });
    return route.fulfill({ status: 500, body: "no" });
  });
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
  await page.route(/\/api\/(settings|workouts|plans|rides)/, async (route) => {
    if (mode === "hang")
      await new Promise<void>((resolve) => {
        releases.push(resolve);
      });
    if (mode === "ok")
      return route.fulfill({
        json: {
          settings: { ftp: { value: 287, at: 5 } },
          workouts: [],
          plans: [],
          rides: [],
        },
      });
    return route.fulfill({ status: 500, body: "no" });
  });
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
  await page.route(/\/api\/(settings|workouts|plans|rides)/, async (route) => {
    await new Promise<void>((resolve) => {
      releases.push(resolve);
    });
    return route.fulfill({
      json: {
        settings: { ftp: { value: 287, at: 5 } },
        workouts: [],
        plans: [],
        rides: [],
      },
    });
  });
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: /^(Account|Sign in)$/ }).click();
  await page.getByLabel("Email address").fill("you@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from your email").fill("123456");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(settings).toBeVisible();
  await expect(page.getByRole("region", { name: "Account" })).toHaveCount(0);
  await expect(settings.getByText("you@example.com")).toBeVisible();
  await expect(settings.getByText("Loading your settings…")).toBeVisible();
  for (const release of releases) release();
  await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
  await expect(settings.getByText("you@example.com")).toBeVisible();
});

test("Settings, signed out, invites the Rider to sign in and fits the width", async ({
  page,
}) => {
  await withFakeAuth(page, false);
  await completeSetup(page);
  await mainMenu(page).getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(
    settings.getByText(/Sign in to keep your settings/),
  ).toBeVisible();
  await expect(
    settings.getByRole("heading", { name: "Profile", exact: true }),
  ).toBeVisible();
  expect(await layoutFaults(page), "Settings, signed out").toEqual([]);
  expect(await uxFaults(page, "[aria-label='Settings']")).toEqual([]);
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

  await page.goto("/");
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

  await page.goto("/");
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

test.describe("Welcome dialog offers signing in to a returning Rider", () => {
  test.use({ storageState: FRESH_STATE });

  const route = (page: Page, settings: object) =>
    page.route(/\/api\/(settings|workouts|plans|rides)/, (r) =>
      r.fulfill({ json: { settings, workouts: [], plans: [], rides: [] } }),
    );
  const popup = (page: Page) =>
    page.getByRole("dialog", { name: "Getting started" });
  const signInByEmail = async (page: Page) => {
    await popup(page).getByRole("button", { name: "Sign in" }).click();
    await page.getByLabel("Email address").fill("you@example.com");
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByLabel("Code from your email").fill("123456");
    expect(await layoutFaults(page), "Welcome, signing in").toEqual([]);
    await popup(page)
      .getByRole("button", { name: "Sign in", exact: true })
      .click();
  };

  test("every state of the dialog fits the width: first visit, signing in, sign-in failed", async ({
    page,
  }) => {
    await withFakeAuth(page, false);
    await page.goto("/");
    await expect(popup(page)).toBeVisible();
    await expect(
      popup(page).getByText(/Already have an account/),
    ).toBeVisible();
    expect(await layoutFaults(page), "Welcome, first visit").toEqual([]);
    expect(await uxFaults(page, "[aria-label='Getting started']")).toEqual([]);
    await popup(page).getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByLabel("Email address")).toBeVisible();
    await expect(
      popup(page).getByRole("button", { name: "Sign in with Google" }),
    ).toBeVisible();
    expect(await layoutFaults(page), "Welcome, sign-in step").toEqual([]);
    await popup(page).getByRole("button", { name: "Back" }).click();
    await expect(popup(page).getByText("Set me up")).toBeVisible();
  });

  test("Welcome shows a sign-in failure with a way out and fits the width", async ({
    page,
  }) => {
    await page.route(/clerk/i, (r) => r.abort());
    await page.goto("/");
    await popup(page).getByRole("button", { name: "Sign in" }).click();
    await expect(popup(page).getByRole("alert")).toContainText(
      "cannot be reached",
    );
    expect(await layoutFaults(page), "Welcome, sign-in failed").toEqual([]);
    await popup(page).getByRole("button", { name: "Back" }).click();
    await popup(page)
      .getByRole("button", { name: "Look around first" })
      .click();
    await expect(popup(page)).toHaveCount(0);
  });

  test("whole path with a fake account, returning Rider: Sign in from Welcome lands on Settings with email and settings, and Welcome stays gone", async ({
    page,
  }) => {
    await withFakeAuth(page, false);
    await route(page, { ftp: { value: 287, at: 5 } });
    await page.goto("/");
    await signInByEmail(page);
    const settings = page.getByRole("region", { name: "Settings" });
    await expect(settings).toBeVisible();
    await expect(popup(page)).toHaveCount(0);
    await expect(settings.getByText("you@example.com")).toBeVisible();
    await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
    expect(await layoutFaults(page), "Settings, signed in").toEqual([]);
    await page.reload();
    await expect(settings).toBeVisible();
    await expect(popup(page)).toHaveCount(0);
  });

  test("an account with no settings yet is offered set-up after signing in from Welcome", async ({
    page,
  }) => {
    await withFakeAuth(page, false);
    await route(page, {});
    await page.goto("/");
    await signInByEmail(page);
    await expect(
      page.getByRole("region", { name: "First-run setup" }),
    ).toBeVisible();
    expect(await layoutFaults(page), "Welcome, set-up offered").toEqual([]);
  });

  test("a Rider already signed in on the device never sees Welcome for settings their account holds", async ({
    page,
  }) => {
    await withFakeAuth(page, true);
    await route(page, { ftp: { value: 287, at: 5 } });
    await page.goto("/");
    await expect(mainMenu(page)).toBeVisible();
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await expect(page.getByLabel(/FTP/i).first()).toHaveValue("287");
    await expect(popup(page)).toHaveCount(0);
  });

  test("dismissing Welcome without signing in behaves as before", async ({
    page,
  }) => {
    await withFakeAuth(page, false);
    await page.goto("/");
    await popup(page)
      .getByRole("button", { name: "Look around first" })
      .click();
    await expect(popup(page)).toHaveCount(0);
    await page.reload();
    await expect(mainMenu(page)).toBeVisible();
    await expect(popup(page)).toHaveCount(0);
  });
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
    hasText: "This browser could not open its storage",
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
