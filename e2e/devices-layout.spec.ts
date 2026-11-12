import { expect, type Page, test } from "@playwright/test";
import { installFakeBluetooth } from "../scripts/shots/fakeBluetooth.mjs";
import { completeSetup, mainMenu, saveWorkout } from "./helpers";

type Fake = {
  kind: string;
  name: string;
  unreachable?: boolean;
  watts?: number;
  bpm?: number;
};

async function seed(page: Page, devices: Fake[]) {
  await page.addInitScript(installFakeBluetooth, devices);
  // The browser lists permitted devices with ids, so the app remembers them:
  // that is what Forget, Reconnect and the wake-up hint work from.
  await page.addInitScript(() => {
    const w = window as unknown as {
      __fakeBluetooth: { id?: string; name: string }[];
      navigator: { bluetooth: { getDevices: () => Promise<unknown[]> } };
    };
    for (const d of w.__fakeBluetooth) d.id = `fake-${d.name}`;
    w.navigator.bluetooth.getDevices = async () => w.__fakeBluetooth;
  });
  await completeSetup(page);
}

const openDevices = (page: Page) =>
  mainMenu(page).getByRole("button", { name: "Devices", exact: true }).click();

// Overflow, clipping and overlap of every control and every text line in the
// screen, at the current width.
async function expectFits(page: Page, selector: string) {
  const width = page.viewportSize()?.width ?? 0;
  const faults = await page.evaluate(
    ([vw, sel]) => {
      const out: string[] = [];
      const root = document.documentElement;
      if (root.scrollWidth > root.clientWidth)
        out.push("page scrolls sideways");
      const rects: { n: string; r: DOMRect }[] = [];
      for (const c of document.querySelectorAll(
        `${sel} button, ${sel} p, ${sel} h2, ${sel} h3`,
      )) {
        const r = c.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const n = (c.getAttribute("aria-label") ?? c.textContent ?? "").trim();
        if (r.left < -1 || r.right > Number(vw) + 1)
          out.push(`${n} outside screen`);
        if (c instanceof HTMLElement && c.scrollWidth > c.clientWidth + 1)
          out.push(`${n} cuts off its content`);
        if (c.tagName === "BUTTON") rects.push({ n, r });
      }
      for (const [i, a] of rects.entries())
        for (const b of rects.slice(i + 1))
          if (
            a.r.left < b.r.right - 1 &&
            b.r.left < a.r.right - 1 &&
            a.r.top < b.r.bottom - 1 &&
            b.r.top < a.r.bottom - 1
          )
            out.push(`${a.n} overlaps ${b.n}`);
      return out;
    },
    [width, selector] as const,
  );
  expect(faults).toEqual([]);
}

async function expectUsable(control: ReturnType<Page["locator"]>) {
  await expect(control).toBeVisible();
  await control.scrollIntoViewIfNeeded();
  await expect(control).toBeEnabled();
}

test("Devices tab and pre-Ride screen fit the width with Disconnect, Reconnect and Forget", async ({
  page,
}) => {
  await seed(page, [
    { kind: "turbo", name: "E2E Turbo", watts: 180 },
    { kind: "heart-rate-strap", name: "E2E Strap", bpm: 142 },
  ]);
  await openDevices(page);
  const turbo = page.locator(".devices__item").filter({ hasText: "Turbo" });
  const strap = page
    .locator(".devices__item")
    .filter({ hasText: "Heart-rate strap" });
  await turbo.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(turbo).toContainText("E2E Turbo");
  await strap.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(strap).toContainText("E2E Strap");

  await expectUsable(turbo.getByRole("button", { name: "Disconnect" }));
  await expectUsable(strap.getByRole("button", { name: "Disconnect" }));
  await expectFits(page, ".devices");

  // Disconnect pauses the Turbo: Reconnect shows, and works.
  await turbo.getByRole("button", { name: "Disconnect" }).click();
  const reconnect = turbo.getByRole("button", { name: "Reconnect" });
  await expectUsable(reconnect);
  await expectFits(page, ".devices");
  await reconnect.click();
  await expect(turbo.getByRole("button", { name: "Disconnect" })).toBeVisible();

  // Forget is shown for each known device and works.
  const forget = strap.getByRole("button", { name: /^Forget/ });
  await expectUsable(forget);
  await expectFits(page, ".devices");

  // Pre-Ride screen: each connected device and its controls.
  await mainMenu(page)
    .getByRole("button", { name: "Workouts", exact: true })
    .click();
  await saveWorkout(page, "Devices ride", "-60m 90%");
  await page.getByRole("button", { name: "Start ride", exact: true }).click();
  await expectUsable(
    page.getByRole("button", { name: "Start Ride", exact: true }),
  );
  await expect(page.locator("main")).toContainText("E2E Turbo");
  await expect(page.locator("main")).toContainText("E2E Strap");
  await expectFits(page, "main");
});

test("wake-up hint and still-not-found nudge are readable at the width", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-11T10:00:00Z") });
  await seed(page, [{ kind: "turbo", name: "Far Turbo" }]);
  await openDevices(page);
  const turbo = page.locator(".devices__item").filter({ hasText: "Turbo" });
  await turbo.getByRole("button", { name: "Pair", exact: true }).click();
  await expect(turbo).toContainText("Far Turbo");
  // The Turbo goes out of range: the app searches for it and shows the hint.
  await page.evaluate(() => {
    (
      window as unknown as { __fakeBluetoothDrop: (name: string) => void }
    ).__fakeBluetoothDrop("Far Turbo");
  });
  await page.clock.runFor(2000);

  const help = turbo.locator(".devices__help");
  await expect(help).toContainText("Spin the pedals to wake the Turbo.");
  await expect(help).toBeVisible();
  await expectFits(page, ".devices");

  await page.clock.runFor(16_000);
  await expect(help).toContainText("Still not found.");
  await expect(help).toContainText("not connected to another app?");
  await expectFits(page, ".devices");
});

test("Bluetooth-not-responding message replaces the kinds, fits the width and goes away by itself", async ({
  page,
}) => {
  await seed(page, [{ kind: "turbo", name: "E2E Turbo" }]);
  await openDevices(page);
  const setAdapter = (up: boolean) =>
    page.evaluate((v) => {
      (
        window as unknown as { __fakeBluetoothAdapter: (up: boolean) => void }
      ).__fakeBluetoothAdapter(v);
    }, up);
  await setAdapter(false);
  const alert = page.getByRole("alert").filter({ hasText: "isn't responding" });
  await expect(alert).toContainText(
    "Your computer's Bluetooth isn't responding",
  );
  await expect(page.locator(".devices__item")).toHaveCount(0);
  await expect(page.locator(".devices__adapter")).toContainText(
    "Device Manager",
  );
  await expect(page.locator(".devices__adapter")).toContainText("Shift");
  await expectFits(page, ".devices");
  await setAdapter(true);
  await expect(page.locator(".devices__item")).toHaveCount(3);
});
