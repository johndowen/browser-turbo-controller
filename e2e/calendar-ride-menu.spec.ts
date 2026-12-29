import { expect, type Page, test } from "@playwright/test";
import { completeSetup, layoutFaults, mainMenu } from "./helpers";

const RIDE_LINES = (start: number) => [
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
  ...[2, 3, 4, 5, 6].map((s) => ({
    type: "sample",
    ts: start + s * 1000,
    power: 100,
    heartRate: null,
    cadence: 90,
    target: 100,
    adjustment: 0,
    speed: 7.263,
    distance: 7.26 * (s - 1),
  })),
  { type: "finish", ts: start + 6000 },
];

const seed = async (page: Page, id: string, start: number) => {
  await page.evaluate(
    async ({ id, lines }: { id: string; lines: unknown[] }) => {
      const db = await new Promise<IDBDatabase>((res, rej) => {
        const o = indexedDB.open("browser-turbo-controller");
        o.onsuccess = () => res(o.result);
        o.onerror = () => rej(o.error);
      });
      const tx = db.transaction("rideLines", "readwrite");
      const s = tx.objectStore("rideLines");
      for (const [seq, l] of lines.entries())
        s.put({ ride: id, seq, line: JSON.stringify(l) });
      await new Promise((res) => {
        tx.oncomplete = res;
      });
    },
    { id, lines: RIDE_LINES(start) },
  );
};

test("a Calendar Ride card opens a menu of the list's actions that works from the keyboard and fits the width", async ({
  page,
}) => {
  await completeSetup(page);
  const start = new Date().setHours(8, 0, 0, 0);
  await seed(page, "menu-a", start);
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  const button = page.getByRole("button", { name: "Actions for Sweet" });
  await button.click();
  const menu = page.getByRole("menu", { name: "Actions for Sweet" });
  const items = menu.getByRole("menuitem");
  await expect(items).toHaveText([
    "Open",
    "Ride today",
    "Download .fit",
    "Upload to intervals.icu",
    "Strava upload page",
    "Delete…",
  ]);
  await expect(items.first()).toBeFocused();
  expect(await layoutFaults(page), "Calendar Ride menu").toEqual([]);
  await page.keyboard.press("ArrowDown");
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await page.locator(".calendar-day .card--select").first().click();
  await expect(menu).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(menu).toHaveCount(0);
  await button.click();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
});

for (const size of [
  { name: "phone", width: 390, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
]) {
  test(`Delete… in the Calendar Ride menu asks first, Cancel keeps the Ride, approval removes only that Ride and it stays gone at ${size.name} width`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await completeSetup(page);
    const start = new Date().setHours(8, 0, 0, 0);
    await seed(page, "del-a", start);
    await seed(page, "del-b", start);
    await page.reload();
    await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
    const buttons = page.getByRole("button", { name: "Actions for Sweet" });
    await expect(buttons).toHaveCount(2);
    await buttons.first().click();
    const menu = page.getByRole("menu", { name: "Actions for Sweet" });
    const del = menu.getByRole("menuitem", { name: "Delete…" });
    await expect(del).toBeVisible();
    await del.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("from this device");
    expect(await layoutFaults(page), "approval from menu").toEqual([]);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(buttons).toHaveCount(2);
    await buttons.first().click();
    await menu.getByRole("menuitem", { name: "Delete…" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "OK", exact: true })
      .click();
    await expect(buttons).toHaveCount(1);
    await page.waitForTimeout(21_000);
    await expect(buttons).toHaveCount(1);
  });
}

const sizes = [
  { name: "phone", width: 390, height: 800 },
  { name: "desktop", width: 1280, height: 800 },
];

for (const size of sizes) {
  test(`2219-S1 the Ride page has its menu beside Back and it works from the keyboard at ${size.name} width`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await completeSetup(page);
    await seed(page, "solo", new Date().setHours(8, 0, 0, 0));
    await page.goto(page.url());
    await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
    await page.getByRole("button", { name: "Actions for Sweet" }).click();
    await page
      .getByRole("menu", { name: "Actions for Sweet" })
      .getByRole("menuitem", { name: "Open" })
      .click();
    const button = page.getByRole("button", { name: "Actions for Sweet" });
    await expect(button).toBeVisible();
    const back = page.getByRole("button", { name: "Back", exact: true });
    const b = await back.boundingBox();
    const a = await button.boundingBox();
    if (!a || !b) throw new Error("no boxes");
    expect(a.x).toBeGreaterThanOrEqual(b.x + b.width);
    expect(a.y).toBeLessThan(b.y + b.height);
    expect(a.y + a.height).toBeGreaterThan(b.y);
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(size.width);
    expect(a.width).toBeGreaterThanOrEqual(44);
    expect(a.height).toBeGreaterThanOrEqual(44);
    await back.focus();
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "Actions for Sweet" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(back).toBeVisible();
    expect(await layoutFaults(page), "Ride page menu").toEqual([]);
  });

  test(`2219-S3 Delete this Ride… in the Ride page menu asks the card's question and closes the page at ${size.name} width`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await completeSetup(page);
    const start = new Date().setHours(8, 0, 0, 0);
    await seed(page, "del-a", start);
    await seed(page, "del-b", start);
    await page.goto(page.url());
    await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
    const buttons = page.getByRole("button", { name: "Actions for Sweet" });
    const menu = page.getByRole("menu", { name: "Actions for Sweet" });
    await buttons.first().click();
    await menu.getByRole("menuitem", { name: "Delete…" }).click();
    const message = page.getByRole("dialog").locator(".dialog__message");
    const asked = await message.textContent();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel" })
      .click();
    await buttons.first().click();
    await menu.getByRole("menuitem", { name: "Open" }).click();
    await expect(buttons).toBeVisible();
    await expect(page.getByRole("button", { name: "Delete…" })).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Delete this Ride…" }),
    ).toHaveCount(0);
    await buttons.click();
    const items = menu.getByRole("menuitem");
    await expect(items).toHaveText([
      "Ride today",
      "Download .fit",
      "Upload to intervals.icu",
      "Strava upload page",
      "Delete this Ride…",
    ]);
    await expect(items.first()).toBeFocused();
    expect(await layoutFaults(page), "Ride page menu").toEqual([]);
    await items.last().click();
    await expect(message).toHaveText(asked ?? "");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cancel" })
      .click();
    await expect(
      page.getByRole("button", { name: "Back", exact: true }),
    ).toBeVisible();
    await expect(buttons).toHaveCount(1);
    await buttons.click();
    await menu.getByRole("menuitem", { name: "Delete this Ride…" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "OK", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Back", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Calendar", exact: true }),
    ).toBeVisible();
    await expect(buttons).toHaveCount(1);
  });
}
