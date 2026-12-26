import { expect, type Page, type Route } from "@playwright/test";
import { WHATS_NEW } from "../packages/web/src/whatsNew";

export async function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const root = document.documentElement;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}"`;
    const insideScroller = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const x = getComputedStyle(p).overflowX;
        if (x === "auto" || x === "scroll") return true;
      }
      return false;
    };

    if (root.scrollWidth > root.clientWidth) {
      faults.push(
        `the page scrolls sideways (${root.scrollWidth}px of ${root.clientWidth}px)`,
      );
    }
    const controls = document.querySelectorAll(
      "button, a[href], input, select, textarea, [role='button']",
    );
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width === 0 || box.height === 0) continue;
      if (style.visibility === "hidden" || insideScroller(el)) continue;
      if (box.left < -1 || box.right > root.clientWidth + 1) {
        faults.push(
          `${name(el)} reaches outside the screen (${Math.round(box.left)} to ${Math.round(box.right)} of ${root.clientWidth}px)`,
        );
      }
      const clips = style.overflowX === "hidden" || style.overflowX === "clip";
      if (
        clips &&
        style.textOverflow !== "ellipsis" &&
        el.scrollWidth > el.clientWidth + 1
      ) {
        faults.push(`${name(el)} cuts its text off`);
      }
    }
    const bar = document.querySelector(".bottom-menu");
    if (bar && getComputedStyle(bar).display !== "none") {
      const items = [...bar.querySelectorAll(".bottom-menu__item")];
      const labels = items.map((item) => {
        const span = item.querySelector("span");
        const range = document.createRange();
        if (span) range.selectNodeContents(span);
        return {
          item,
          text: span?.textContent ?? "",
          box: range.getBoundingClientRect(),
        };
      });
      for (const { item, text, box } of labels) {
        const ib = item.getBoundingClientRect();
        if (box.left < ib.left - 0.5 || box.right > ib.right + 0.5) {
          faults.push(`bar label "${text}" is wider than its own item`);
        }
      }
      labels.forEach((label, i) => {
        const previous = labels[i - 1];
        if (previous && label.box.left - previous.box.right < 2) {
          faults.push(
            `bar labels "${previous.text}" and "${label.text}" touch`,
          );
        }
      });
      const scroller = document.scrollingElement ?? root;
      const before = scroller.scrollTop;
      scroller.scrollTop = scroller.scrollHeight;
      const barTop = bar.getBoundingClientRect().top;
      const main = document.querySelector(".app-main");
      const content = [...(main?.children ?? [])].filter(
        (child) => child !== bar && !child.contains(bar),
      );
      const last = content[content.length - 1];
      if (last && last.getBoundingClientRect().bottom > barTop + 0.5) {
        faults.push("the bar covers the last content when scrolled to the end");
      }
      scroller.scrollTop = before;
    }
    return faults;
  });
}

export const mainMenu = (page: Page) =>
  page.getByRole("navigation", { name: "Main", exact: true });

export const SETUP_DONE_STATE = process.env.E2E_PORT
  ? `e2e/.state/setup-done-${process.env.E2E_PORT}.json`
  : "e2e/.state/setup-done.json";

export const SETUP_DONE_WEBKIT_STATE = "e2e/.state/setup-done-webkit.json";

export const FRESH_STATE = {
  cookies: [],
  origins: [
    {
      origin: `http://127.0.0.1:${process.env.E2E_PORT ?? 4174}`,
      localStorage: [
        {
          name: "fake-auth",
          value: JSON.stringify({ email: "rider@example.com" }),
        },
      ],
    },
  ],
};

function keepWorkouts() {
  const kept = new Map<string, Record<string, unknown>>();
  return (route: Route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const workout = JSON.parse(request.postData() ?? "{}");
      kept.set(String(workout.id), workout);
      return route.fulfill({ json: { ok: true } });
    }
    if (request.method() === "DELETE") {
      kept.delete(new URL(request.url()).searchParams.get("id") ?? "");
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { workouts: [...kept.values()] } });
  };
}

export async function acceptWorkoutSaves(page: Page) {
  await page.context().route("**/api/records-workouts**", keepWorkouts());
}

export async function completeSetup(
  page: Page,
  ftp: string | null = "200",
  options: { fresh?: boolean } = {},
) {
  await acceptWorkoutSaves(page);
  await page.goto("/");
  if (!options.fresh && ftp === "200") {
    const setUp = await mainMenu(page)
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
    if (setUp) return openWorkouts(page);
  }
  const setup = page.getByRole("region", { name: "First-run setup" });
  const setMeUp = page.getByRole("button", { name: "Set me up", exact: true });
  await setMeUp.or(setup).first().waitFor();
  if (await setMeUp.isVisible()) {
    await setMeUp.click();
  }
  await expect(setup).toBeVisible();
  if (ftp === null) {
    await setup.getByRole("button", { name: "Skip everything" }).click();
  } else {
    await setup.getByRole("spinbutton", { name: "FTP" }).fill(ftp);
    await setup.getByRole("button", { name: "Next", exact: true }).click();
    for (let step = 0; step < 3; step++) {
      await setup.getByRole("button", { name: "Skip", exact: true }).click();
    }
  }
  await expect(setup).toHaveCount(0);
  await expect(mainMenu(page)).toBeVisible();
  await openWorkouts(page);
}

export async function openWorkouts(page: Page) {
  const workouts = mainMenu(page).getByRole("button", {
    name: "Workouts",
    exact: true,
  });
  await workouts.click({ timeout: 2000 }).catch(() => undefined);
}

export async function openBlankWorkout(page: Page) {
  await openWorkouts(page);
  await page.getByRole("button", { name: "New Workout", exact: true }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
}

export async function reopenWorkout(page: Page, name: string) {
  await openWorkouts(page);
  await page.getByRole("button", { name: "Mine", exact: true }).click();
  await page
    .locator(".wk-grid")
    .getByRole("button")
    .filter({ hasText: name })
    .click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
}

export async function saveWorkout(page: Page, name: string, text: string) {
  if (
    !(await page
      .getByRole("textbox", { name: "Name", exact: true })
      .isVisible())
  )
    await openBlankWorkout(page);
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await page.getByRole("textbox", { name: "Workout notation" }).fill(text);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".wk-status")).toHaveText("Saved");
}

export async function openSimulatedRide(page: Page) {
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await expect(page.locator(".sidebar-item:not(:disabled)")).toHaveCount(0);
  await expect(page.locator(".bottom-menu")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start Ride", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      "Connect a Turbo on the Devices tab or use the simulated Turbo to start.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Use simulated Turbo" }).click();
  await expect(
    page.getByRole("button", { name: "Use simulated Turbo" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Start Ride", exact: true }).click();
  const controls = page.getByRole("region", {
    name: "Ride controls",
    exact: true,
  });
  const withoutMusic = page.getByRole("button", { name: "Ride without music" });
  await expect(controls.or(withoutMusic)).toBeVisible();
  if (await withoutMusic.isVisible()) await withoutMusic.click();
  await expect(
    page.getByRole("region", { name: "Ride controls", exact: true }),
  ).toBeVisible();
}

export const simulator = (page: Page) =>
  page
    .locator("details")
    .filter({ has: page.locator("summary", { hasText: "Simulator" }) });
export const rideStatus = (page: Page) => page.locator(".ride-status");
export const rideTile = (page: Page, label: string) =>
  page.locator(".ride-pill").filter({
    has: page.locator(".ride-pill-label", {
      hasText: new RegExp(`^${label}$`),
    }),
  });

export async function openMusicPanel(page: Page) {
  const panel = page.getByRole("region", { name: "Music and Coach" });
  if (!(await panel.isVisible()))
    await page.locator(".ride-music-button").click();
  await panel.waitFor();
  return panel;
}

export interface FakeAccountOptions {
  seasonAsked?: boolean;
  whatsNewSeen?: boolean;
  settings?: Record<string, unknown>;
  plans?: Record<string, unknown>[];
  days?: {
    date: string;
    load: number;
    fitness: number;
    fatigue: number;
    form: number;
  }[];
}

export const SETUP_PROFILE = { ftp: 200 };

export async function fakeAccount(
  page: Page,
  options: FakeAccountOptions = {},
) {
  await page.addInitScript(
    (value) => {
      localStorage.setItem("fake-auth", value);
    },
    JSON.stringify({ email: "rider@example.com" }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { userId: "fake-user" } }),
  );
  await page.route("**/api/fitness", (route) =>
    route.fulfill({ json: { days: options.days ?? [] } }),
  );
  const fromSavedState = (await page.context().storageState()).origins.some(
    (o) => o.localStorage.some((e) => e.name === "browser-owner"),
  );
  const saved = new Map(
    Object.entries({
      ...(options.seasonAsked === false ? {} : { seasonPlanAsked: true }),
      ...(options.whatsNewSeen === false
        ? {}
        : { whatsNewSeen: WHATS_NEW[0]?.id }),
      ...(fromSavedState ? SETUP_PROFILE : {}),
      ...options.settings,
    }),
  );
  await page.route("**/api/records-settings", (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const change = JSON.parse(request.postData() ?? "{}");
      if (Array.isArray(change.settings)) {
        for (const c of change.settings) saved.set(c.key, c.value);
        return route.fulfill({ json: { settings: change.settings } });
      }
      saved.set(change.key, change.value);
      return route.fulfill({ json: {} });
    }
    return route.fulfill({
      json: {
        settings: [...saved].map(([key, value]) => ({ key, value, at: 1 })),
      },
    });
  });
  await page.route("**/api/records-workouts**", keepWorkouts());
  const plans = new Map<string, Record<string, unknown>>(
    (options.plans ?? []).map((p) => [String(p.date), p]),
  );
  await page.route("**/api/records-plans**", (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const plan = JSON.parse(request.postData() ?? "{}");
      plans.set(plan.date, plan);
      return route.fulfill({ json: {} });
    }
    if (request.method() === "DELETE") {
      plans.delete(new URL(request.url()).searchParams.get("id") ?? "");
      return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: { plans: [...plans.values()] } });
  });
  await page.route("**/api/records-rides", (route) =>
    route.fulfill({
      json: { rides: [], deleted: [], cursor: null, ids: [], missing: [] },
    }),
  );
}
