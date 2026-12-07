import { expect, type Page, test } from "@playwright/test";
import {
  completeSetup,
  mainMenu,
  openSimulatedRide,
  rideStatus,
  rideTile,
  saveWorkout,
  simulator,
} from "./helpers";

const hourWorkout =
  "Warmup\n-20m 60%\n\nMain set\n-30m 90%\n\nCooldown\n-10m 50%";

async function prepareRide(page: Page) {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "One hour", hourWorkout);
  await openSimulatedRide(page);
}

async function startPedalling(page: Page) {
  await simulator(page).locator("summary").click();
  await simulator(page)
    .getByRole("button", { name: "Start pedalling", exact: true })
    .click();
  await page.clock.runFor(250);
  await expect(rideStatus(page)).not.toContainText("Paused");
}

test("simulated Turbo rides 60 minutes at 20m, 50m and completion without real-time waits", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await prepareRide(page);
  await expect(rideStatus(page)).toContainText("Paused: start pedalling");
  await expect(rideTile(page, "Elapsed").locator("b")).toHaveText("0:00");
  await expect(simulator(page)).not.toHaveAttribute("open", "");
  await page.getByRole("button", { name: /^Show \d+ laps?$/ }).click();
  await startPedalling(page);
  await simulator(page).locator("summary").click();

  await page.clock.fastForward("20:00");
  await expect(rideTile(page, "Elapsed").locator("b")).toHaveText("20:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("40:00");
  await expect(
    page.getByRole("region", { name: "Lap and Workout profile" }),
  ).toContainText("Current Lap · 2 of 3");
  await expect(page.getByLabel("Lap left")).toHaveText("30:00");
  await expect(page.getByText("Target 180 W", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("120");
  await expect(
    page.getByRole("table", { name: "Laps" }).locator('[aria-current="step"]'),
  ).toContainText("Main set");

  await page.clock.fastForward("30:00");
  await expect(rideTile(page, "Elapsed").locator("b")).toHaveText("50:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("10:00");
  await expect(
    page.getByRole("region", { name: "Lap and Workout profile" }),
  ).toContainText("Current Lap · 3 of 3");
  await expect(page.getByText("Target 100 W", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("180");
  await expect(
    page.getByRole("table", { name: "Laps" }).locator('[aria-current="step"]'),
  ).toContainText("Cooldown");

  await page.clock.fastForward("10:00");
  await expect(rideTile(page, "Elapsed").locator("b")).toHaveText("1:00:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("0:00");
  await expect(
    page.getByRole("region", { name: "Lap and Workout profile" }),
  ).toContainText("Cool-down");
  await expect(
    page.getByRole("table", { name: "Laps" }).locator('[aria-current="step"]'),
  ).toHaveCount(0);
  const lapHeaders = page
    .getByRole("table", { name: "Laps" })
    .getByRole("columnheader");
  await expect(lapHeaders).toHaveText([
    "#",
    "Lap",
    "Duration",
    "Target",
    "Avg W",
    "Avg HR",
  ]);
  await expect(page.getByTestId("dial-target")).toHaveCount(0);
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("100");
  await expect(rideTile(page, "Average power").locator("b")).toHaveText("147");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(rideStatus(page)).toHaveText("Finished");
  const saved = page.getByRole("region", { name: "Ride saved" });
  await expect(saved).toContainText("Ride saved");
  await expect(saved).toContainText("Duration");
  await expect(saved).toContainText("Distance");
  await expect(saved).toContainText("Load");
  await expect(saved.locator(".btn--primary")).toHaveCount(1);
  await expect(page.getByRole("region", { name: "Ride controls" })).toHaveCount(
    0,
  );
  for (const name of ["Pause", "Resume"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(
      0,
    );
  }
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("–");
  await page.getByRole("button", { name: "Back to library" }).click();
  await expect(mainMenu(page)).toBeVisible();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Calendar", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table")).toContainText("One hour", {
    timeout: 30_000,
  });
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("table")).toContainText("One hour", {
    timeout: 30_000,
  });
});

test("paused time and a dropped Turbo do not consume Workout time", async ({
  page,
}) => {
  await prepareRide(page);
  await startPedalling(page);
  await page.clock.fastForward("20:00");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.clock.fastForward("10:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("40:00");
  await expect(rideStatus(page)).toContainText("Paused");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.clock.fastForward("05:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("35:00");
  await simulator(page)
    .getByRole("button", { name: "Drop Turbo", exact: true })
    .click();
  await expect(rideStatus(page)).toContainText(
    "Paused: the Turbo disconnected",
  );
  await page.clock.fastForward("10:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("35:00");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Turbo is not connected" }),
  ).toBeVisible();
  await simulator(page)
    .getByRole("button", { name: "Reconnect Turbo", exact: true })
    .click();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.clock.fastForward("05:00");
  await expect(rideTile(page, "To go").locator("b")).toHaveText("30:00");
});

test("ride Intensity buttons enforce the 75–125% limits and update the target", async ({
  page,
}) => {
  await prepareRide(page);
  const intensity = page.getByRole("region", {
    name: "Intensity",
    exact: true,
  });
  const value = page.getByLabel("Intensity as percent of Target");
  const raise = intensity.getByRole("button", { name: "+1%", exact: true });
  const lower = intensity.getByRole("button", { name: "−1%", exact: true });
  await expect(value).toContainText("100%");
  await raise.click();
  await raise.click();
  await expect(value).toContainText("102%");
  await expect(page.getByText("Target 122 W", { exact: true })).toBeVisible();
  for (let i = 0; i < 23; i++) await raise.click();
  await expect(value).toContainText("125%");
  await expect(raise).toBeDisabled();
  await expect(page.getByText("Target 150 W", { exact: true })).toBeVisible();
  for (let i = 0; i < 50; i++) await lower.click();
  await expect(value).toContainText("75%");
  await expect(lower).toBeDisabled();
  await expect(page.getByText("Target 90 W", { exact: true })).toBeVisible();
});

test("the Ride screen keeps the sidebar entries disabled, and no way out skips the confirmation", async ({
  page,
}) => {
  await prepareRide(page);
  await startPedalling(page);
  await expect(page.locator(".sidebar-item")).toHaveCount(5);
  await expect(page.locator(".sidebar-item:not(:disabled)")).toHaveCount(0);
  await expect(page.locator(".bottom-menu")).toHaveCount(0);
  await expect(page.locator(".ride-header__chip")).toBeVisible();
  await expect(page.getByText(/Tempo · 60 min · FTP 200 W/)).toBeVisible();

  const dialog = page.getByRole("dialog", { name: "Confirm" });
  const leave = [
    () => page.getByRole("button", { name: "Back to library" }).click(),
    () => page.goBack(),
    () => page.keyboard.press("Escape"),
  ];
  for (const attempt of leave) {
    await attempt();
    await expect(dialog).toContainText("discard the Ride in progress");
    await dialog.getByRole("button", { name: "Keep riding" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Ride controls", exact: true }),
    ).toBeVisible();
  }

  await page.goBack();
  await dialog
    .getByRole("button", { name: "Discard Ride", exact: true })
    .click();
  await expect(page.locator(".sidebar-item:disabled")).toHaveCount(0);
  await expect(
    page.locator(".bottom-menu, .sidebar-item").first(),
  ).toBeAttached();
});

test("one primary button toggles Pause and Resume, and the bar keeps its buttons", async ({
  page,
}) => {
  await prepareRide(page);
  await startPedalling(page);
  const bar = page.getByRole("region", { name: "Ride controls", exact: true });
  const labels = () => bar.getByRole("button").allTextContents();
  const riding = await labels();
  await expect(bar.locator(".btn--primary")).toHaveText("Pause");
  await expect(bar.locator(".btn--danger")).toHaveText("Discard…");
  await bar.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(bar.locator(".btn--primary")).toHaveText("Resume");
  await expect(
    bar.getByRole("button", { name: "Pause", exact: true }),
  ).toHaveCount(0);
  const paused = await labels();
  expect(paused.length).toBe(riding.length);
  await bar.getByRole("button", { name: "Resume", exact: true }).click();
  await expect(bar.locator(".btn--primary")).toHaveText("Pause");
});

test("the control bar docks at the top, moves to the bottom by keyboard, and stays there after a reload", async ({
  page,
}) => {
  await prepareRide(page);
  const bar = page.locator(".control-bar");
  await expect(bar).toHaveClass(/control-bar--top/);
  const barBox = await bar.boundingBox();
  const viewport = page.viewportSize();
  expect(barBox?.y ?? 1e9).toBeLessThan((viewport?.height ?? 0) / 4);
  const handle = page.getByRole("button", { name: "Move controls" });
  await handle.focus();
  await page.keyboard.press("Enter");
  await expect(bar).toHaveClass(/control-bar--bottom/);
  await page.keyboard.press("Enter");
  await expect(bar).toHaveClass(/control-bar--top/);
  await page.keyboard.press("Enter");
  await expect(bar).toHaveClass(/control-bar--bottom/);
  await startPedalling(page);
  await page.clock.fastForward("00:30");
  await page.reload();
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await page.getByRole("button", { name: "Resume Ride" }).click();
  await expect(page.locator(".control-bar")).toHaveClass(/control-bar--bottom/);
});

test("dragging the Move controls handle to the bottom docks the bar there, wherever it is released", async ({
  page,
}) => {
  await prepareRide(page);
  const bar = page.locator(".control-bar");
  await expect(bar).toHaveClass(/control-bar--top/);
  const box = await page
    .getByRole("button", { name: "Move controls" })
    .boundingBox();
  const x = (box?.x ?? 0) + (box?.width ?? 0) / 2;
  const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, (page.viewportSize()?.height ?? 700) - 5, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(bar).toHaveClass(/control-bar--bottom/);
});

test("the Laps card hides and shows with the keyboard and keeps its state across Lap changes", async ({
  page,
}) => {
  await prepareRide(page);
  const laps = page.getByRole("region", { name: "Laps", exact: true });
  await expect(laps.getByText("3 Laps", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Laps" })).toHaveCount(0);
  await laps.getByRole("button", { name: "Show 3 laps" }).click();
  await expect(page.getByRole("table", { name: "Laps" })).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Laps" }).locator('[aria-current="step"]'),
  ).toContainText("Warmup");
  await expect(
    page
      .getByRole("table", { name: "Laps" })
      .locator('[aria-current="step"] td')
      .nth(4),
  ).toHaveText("–");
  await laps.getByRole("button", { name: "Hide" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: "Laps" })).toHaveCount(0);
  await expect(laps.getByText("Warmup")).toBeVisible();
  await expect(laps.getByText(/\d+:\d\d left/)).toBeVisible();
  await startPedalling(page);
  await page.clock.fastForward("20:00");
  await expect(page.getByRole("table", { name: "Laps" })).toHaveCount(0);
  await expect(laps.getByText("Main set")).toBeVisible();
  await laps.getByRole("button", { name: "Show 3 laps" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("table", { name: "Laps" })).toBeVisible();
});

test("Ride messages sit in one place: confirmations go away, problems stay and say what to do", async ({
  page,
}) => {
  await prepareRide(page);
  await startPedalling(page);
  const before = await page.locator(".ride-readouts").boundingBox();
  await page.getByRole("button", { name: "Lap", exact: true }).click();
  const toast = page.locator(".ride-toast");
  await expect(toast).toContainText("Lap added");
  expect(await page.locator(".ride-readouts").boundingBox()).toEqual(before);
  await page.clock.fastForward("00:06");
  await expect(toast).not.toContainText("Lap added");

  await simulator(page)
    .getByRole("button", { name: "Drop Turbo", exact: true })
    .click();
  const problem = page
    .getByRole("alert")
    .filter({ hasText: "The Turbo disconnected" });
  await expect(problem).toContainText("Problem");
  await page.clock.fastForward("00:30");
  await expect(problem).toBeVisible();
});

test("the active Lap's Duration counts down with the Current Lap card, holds while Paused and follows a skip", async ({
  page,
}) => {
  await prepareRide(page);
  await page.getByRole("button", { name: /^Show \d+ laps?$/ }).click();
  const activeDuration = page
    .getByRole("table", { name: "Laps" })
    .locator('[aria-current="step"] td')
    .nth(2);
  await expect(activeDuration).toHaveText("20:00");
  await startPedalling(page);
  await page.clock.fastForward("05:00");
  await expect(activeDuration).toHaveText("15:00");
  await expect(page.getByLabel("Lap left")).toHaveText("15:00");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.clock.fastForward("01:00");
  await expect(activeDuration).toHaveText("15:00");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByRole("button", { name: "Skip step", exact: true }).click();
  await expect(
    page.getByRole("table", { name: "Laps" }).locator('[aria-current="step"]'),
  ).toContainText("Main set");
  await expect(activeDuration).toHaveText("30:00");
  await expect(page.getByLabel("Lap left")).toHaveText("30:00");
});

test("a finished Lap shows the time it took, not the planned time", async ({
  page,
}) => {
  await prepareRide(page);
  await page.getByRole("button", { name: /^Show \d+ laps?$/ }).click();
  await startPedalling(page);
  await page.clock.fastForward("05:00");
  await page.getByRole("button", { name: "Skip step", exact: true }).click();
  const firstRow = page
    .getByRole("table", { name: "Laps" })
    .locator("tbody tr")
    .first();
  await expect(firstRow.locator("td").nth(2)).toHaveText("5:00");
});

test("after Finish the dial, tiles and Laps card no longer look live", async ({
  page,
}) => {
  await prepareRide(page);
  await startPedalling(page);
  await page.clock.fastForward("01:00");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("region", { name: "Ride saved" })).toBeVisible();
  await expect(page.getByLabel("Power", { exact: true })).toHaveText("–");
  await expect(rideTile(page, "Speed").locator("b")).toHaveText("–");
  for (const ring of ["heart-rate", "cadence"]) {
    await expect(page.locator(`[data-ring-label=${ring}] b`)).toHaveText("–");
  }
  await expect(
    page.getByRole("region", { name: "Lap and Workout profile" }),
  ).toContainText("Ride finished");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the Simulator is one collapsed disclosure in the status line", async ({
  page,
}) => {
  await prepareRide(page);
  const bar = page.locator(".ride-statusbar");
  await expect(bar.locator("details").last()).not.toHaveAttribute("open", "");
  await expect(bar).not.toContainText("Simulator.");
});

test("a message while the control bar is docked at the top does not cover a control", async ({
  page,
}) => {
  await prepareRide(page);
  await startPedalling(page);
  const bar = page.getByRole("region", { name: "Ride controls", exact: true });
  await expect(bar).toHaveClass(/control-bar--top/);
  await page.getByRole("button", { name: "Lap", exact: true }).click();
  const toast = page.locator(".ride-toast__text");
  await expect(toast).toBeVisible();
  const barBox = await bar.boundingBox();
  const toastBox = await toast.boundingBox();
  if (!barBox || !toastBox) throw new Error("missing box");
  expect(
    toastBox.y >= barBox.y + barBox.height ||
      toastBox.y + toastBox.height <= barBox.y,
  ).toBe(true);
});

test("a Heart-rate Step shows heart rate against the target and changes power after the 3-minute wait", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await completeSetup(page);
  await page.clock.pauseAt(new Date("2026-11-11T11:00:00Z"));
  await saveWorkout(page, "Hold", "Base\n-20m 140bpm\n\nEasy\n-5m 50%");
  await openSimulatedRide(page);
  await startPedalling(page);
  await page.clock.runFor(2000);
  await expect(page.getByLabel("Heart rate", { exact: true })).toBeVisible();
  await expect(page.locator(".ride-dial-target")).toHaveText("Target 140 bpm");
  await expect(rideTile(page, "Power").locator("b")).toHaveText("130");
  await page.clock.fastForward("02:50");
  await expect(rideTile(page, "Power").locator("b")).toHaveText("130");
  await page.clock.runFor("00:40");
  await expect(rideTile(page, "Power").locator("b")).not.toHaveText("130");
});

async function expectEmptyCalendar(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Nothing on the Calendar yet" }),
  ).toBeVisible();
  await expect(page.locator(".calendar-week")).toHaveCount(0);
}

async function finishAndOpenCalendar(page: Page) {
  await prepareRide(page);
  await startPedalling(page);
  await page.clock.fastForward("01:00");
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("region", { name: "Ride saved" })).toBeVisible();
  await page.getByRole("button", { name: "View on Calendar" }).click();
}

test("a finished Ride's Calendar link opens the List with Download .fit, other routes open Weeks", async ({
  page,
}) => {
  await finishAndOpenCalendar(page);
  const download = page.getByRole("button", { name: "Download .fit" }).first();
  await expect(download).toBeInViewport();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    download.click(),
  ]);
  expect(file.suggestedFilename()).toMatch(/\.fit$/);
  await mainMenu(page).getByRole("button", { name: "Workouts" }).click();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page
      .getByRole("radio", { name: "Weeks" })
      .or(page.getByRole("button", { name: "Weeks" })),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Download .fit" })).toHaveCount(
    0,
  );
});

test("the Ride just finished is in view in the List with its Download .fit button visible", async ({
  page,
}) => {
  await finishAndOpenCalendar(page);
  await expect(
    page.getByRole("button", { name: "Download .fit" }).first(),
  ).toBeInViewport();
});

test("A browser test in the Simulator rides a short Ride, deletes it, waits longer than the sync interval, and checks the Ride is absent from the list and the calendar, with the server fake empty", async ({
  page,
}) => {
  await finishAndOpenCalendar(page);
  await page.getByRole("button", { name: "Delete…" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("from this device");
  await expect(page.getByRole("dialog")).toContainText("stays there");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "OK", exact: true })
    .click();
  await expect(page.getByRole("button", { name: "Delete…" })).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "Deleted" }),
  ).toBeVisible();
  await page
    .getByRole("radio", { name: "Weeks" })
    .or(page.getByRole("button", { name: "Weeks" }))
    .first()
    .click();
  await expectEmptyCalendar(page);
  await page.clock.fastForward(30_000);
  await expectEmptyCalendar(page);
  await page
    .getByRole("radio", { name: "List" })
    .or(page.getByRole("button", { name: "List", exact: true }))
    .first()
    .click();
  await expect(page.getByRole("button", { name: "Delete…" })).toHaveCount(0);
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expectEmptyCalendar(page);
});

test("each Ride's actions in the Calendar List are visible without sideways scrolling at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await finishAndOpenCalendar(page);
  const list = page.locator(".history").first();
  const sideways = await list.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(sideways).toBeLessThanOrEqual(0);
  for (const name of ["Open", "Download .fit", "Delete…"]) {
    const box = await page
      .getByRole("button", { name, exact: true })
      .first()
      .boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(box && box.x >= 0 && box.x + box.width <= width, name).toBe(true);
  }
});

test("following the link does not change the Rider's default Calendar view", async ({
  page,
}) => {
  await finishAndOpenCalendar(page);
  await expect(
    page.getByRole("button", { name: "Download .fit" }).first(),
  ).toBeVisible();
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page
      .getByRole("radio", { name: "Weeks" })
      .or(page.getByRole("button", { name: "Weeks" })),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Download .fit" })).toHaveCount(
    0,
  );
});

test("on a laptop the side navigation is collapsed during a Ride and can be brought back, the Workout profile takes the full width, and the Rider's choice to collapse is remembered", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 1024,
    "the sidebar is desktop only",
  );
  await prepareRide(page);
  const sidebar = page.locator(".sidebar");
  await expect(sidebar).toBeHidden();
  const profile = page.getByRole("region", { name: "Lap and Workout profile" });
  const main = await page.locator(".ride-grid").boundingBox();
  const box = await page.getByTestId("ride-live-chart").boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan((main?.width ?? 0) - 2);
  await expect(profile).toBeVisible();
  await page.getByRole("button", { name: "Show navigation" }).click();
  await expect(sidebar).toBeVisible();
  await expect(page.locator(".sidebar-item:not(:disabled)")).toHaveCount(0);
  await page.getByRole("button", { name: "Hide navigation" }).click();
  await expect(sidebar).toBeHidden();
});

test("a returning Rider who collapsed the navigation finds it collapsed after a reload, a new Rider finds it open", async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) < 1024,
    "the sidebar is desktop only",
  );
  await completeSetup(page);
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.getByRole("button", { name: "Hide navigation" }).click();
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.reload();
  await expect(page.locator(".sidebar")).toBeHidden();
  await page.getByRole("button", { name: "Show navigation" }).click();
  await page.reload();
  await expect(page.locator(".sidebar")).toBeVisible();
});

test("the chart sits below the dial and every live number, and the Laps table is below the live view", async ({
  page,
}) => {
  await prepareRide(page);
  const live = page.locator(".ride-live");
  const chart = page.getByTestId("ride-live-chart");
  const liveBox = await live.boundingBox();
  const chartBox = await chart.boundingBox();
  expect(chartBox?.y ?? 0).toBeGreaterThanOrEqual((liveBox?.y ?? 1e9) - 1);
  expect((chartBox?.y ?? 1e9) + (chartBox?.height ?? 0)).toBeLessThanOrEqual(
    (liveBox?.y ?? 0) + (liveBox?.height ?? 0) + 1,
  );
  const readoutsBox = await page
    .getByRole("region", { name: "Ride readouts" })
    .boundingBox();
  expect(chartBox?.y ?? 0).toBeGreaterThanOrEqual(
    (readoutsBox?.y ?? 1e9) + (readoutsBox?.height ?? 0) - 1,
  );
  for (const name of ["Ride readouts", "Lap and Workout profile"]) {
    const box = await page.getByRole("region", { name }).boundingBox();
    expect((box?.y ?? 0) >= (liveBox?.y ?? 1e9) - 1).toBe(true);
    expect(
      (box?.y ?? 1e9) + (box?.height ?? 0) <=
        (liveBox?.y ?? 0) + (liveBox?.height ?? 0) + 1,
    ).toBe(true);
  }
  const lapsBox = await page
    .getByRole("region", { name: "Laps", exact: true })
    .boundingBox();
  expect(
    (lapsBox?.y ?? 0) >= (liveBox?.y ?? 0) + (liveBox?.height ?? 0) - 1,
  ).toBe(true);
  await expect(live.getByLabel("Workout graph")).toHaveCount(1);
});
