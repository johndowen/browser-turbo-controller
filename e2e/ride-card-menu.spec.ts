import { expect, type Page, test } from "@playwright/test";
import { completeSetup, mainMenu } from "./helpers";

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

const weekDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset);
  return d.setHours(8, 0, 0, 0);
};

const openCalendar = async (
  page: Page,
  size: { width: number; height: number },
) => {
  await page.setViewportSize(size);
  await completeSetup(page);
  await seed(
    page,
    "card-first",
    size.width < 600
      ? weekDay(-0 + ((new Date().getDay() + 6) % 7))
      : weekDay(0),
  );
  await seed(
    page,
    "card-last",
    size.width < 600 ? weekDay((new Date().getDay() + 6) % 7) : weekDay(6),
  );
  await page.reload();
  await mainMenu(page).getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("button", { name: "Actions for Sweet" }),
  ).toHaveCount(2);
};

const SIZES = [
  { width: 390, height: 800 },
  { width: 1280, height: 800 },
];

for (const size of SIZES) {
  test(`1007-S1 a Ride card's chart and figures span the full inner width below the title row at ${size.width}px`, async ({
    page,
  }) => {
    await openCalendar(page, size);
    const card = page.locator(".calendar-day .card--select").first();
    const box = async (sel: string) =>
      card
        .locator(sel)
        .first()
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top };
        });
    const outer = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        left:
          r.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth),
        right:
          r.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth),
      };
    });
    for (const sel of ["svg:not(.icon)", ".card__facts"]) {
      const b = await box(sel);
      expect(Math.abs(b.left - outer.left), `${sel} left`).toBeLessThan(2);
      expect(Math.abs(b.right - outer.right), `${sel} right`).toBeLessThan(2);
    }
    const title = await box("b");
    expect((await box("svg:not(.icon)")).top).toBeGreaterThan(title.top);
  });

  test(`1007-S3 a Ride card's menu stays inside the screen with plain icon rows and a red Delete… last, from the first and last day at ${size.width}px`, async ({
    page,
  }) => {
    await openCalendar(page, size);
    const buttons = page.getByRole("button", { name: "Actions for Sweet" });
    for (const which of [buttons.first(), buttons.last()]) {
      await which.click();
      const menu = page.getByRole("menu", { name: "Actions for Sweet" });
      await expect(menu).toBeVisible();
      const m = await menu.boundingBox();
      const { x, width } = m ?? { x: -1, width: 9999 };
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(size.width);
      // not clipped: the element at each menu corner and centre is the menu
      const hit = await menu.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [
          [r.left + 8, r.top + 8],
          [r.right - 8, r.top + 8],
          [r.left + 8, r.bottom - 8],
          [r.right - 8, r.bottom - 8],
        ].map(([x, y]) =>
          el.contains(document.elementFromPoint(x ?? 0, y ?? 0)),
        );
      });
      const info = await menu.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const x = document.elementFromPoint(r.left + 8, r.top + 8);
        return JSON.stringify({
          s: e.getAttribute("style"),
          r: [r.left, r.top, r.width, r.height],
          at: x?.outerHTML.slice(0, 80),
        });
      });
      expect(hit, info).toEqual([true, true, true, true]);
      const items = menu.getByRole("menuitem");
      const rows = await items.evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return {
            text: el.textContent,
            icon: el.querySelectorAll("svg").length,
            style: [
              s.borderTopWidth,
              s.textDecorationLine,
              s.backgroundColor,
              s.fontSize,
            ].join("|"),
            color: s.color,
            top: el.getBoundingClientRect().top,
          };
        }),
      );
      expect(rows.map((r) => r.icon)).toEqual(rows.map(() => 1));
      const plain = rows.slice(0, -1);
      expect(new Set(plain.map((r) => r.style)).size).toBe(1);
      expect(plain.map((r) => r.style)[0]).not.toContain("underline");
      const last = rows[rows.length - 1] ?? { text: "", color: "" };
      expect(last.text).toContain("Delete…");
      const [r = 0, g = 255, b = 255] = (last.color.match(/\d+/g) ?? []).map(
        Number,
      );
      expect(r).toBeGreaterThan(g + 40);
      expect(r).toBeGreaterThan(b + 40);
      const divider = await menu.evaluate((el) =>
        Array.from(el.children).some((c) => {
          const s = getComputedStyle(c);
          return (
            c.getAttribute("role") === "separator" ||
            parseFloat(s.borderTopWidth) > 0 ||
            parseFloat(getComputedStyle(c, "::before").borderTopWidth) > 0
          );
        }),
      );
      expect(divider).toBe(true);
      await page.keyboard.press("Escape");
    }
  });
}

test("1007-S2 a Ride card's menu button is a borderless icon no larger than 28px labelled with the Ride name", async ({
  page,
}) => {
  await openCalendar(page, { width: 390, height: 800 });
  const button = page
    .getByRole("button", { name: "Actions for Sweet" })
    .first();
  const look = await button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      w: r.width,
      h: r.height,
      border: getComputedStyle(el).borderTopWidth,
      icons: el.querySelectorAll("svg").length,
    };
  });
  expect(look.icons).toBe(1);
  expect(look.border).toBe("0px");
  expect(look.w).toBeLessThanOrEqual(28);
  expect(look.h).toBeLessThanOrEqual(28);
});

test("1007-S4 a Ride card in a narrow desktop day column shows the Load source as a short one-line tag beside Load", async ({
  page,
}) => {
  await openCalendar(page, { width: 1280, height: 800 });
  const card = page.locator(".calendar-day .card--select").first();
  await expect(card).not.toContainText("Load source");
  const tag = card.getByText("power", { exact: true });
  await expect(tag).toHaveCount(1);
  expect(await tag.evaluate((el) => el.getClientRects().length)).toBe(1);
  const same = await card.evaluate((el) => {
    const t = Array.from(el.querySelectorAll("*")).find(
      (e) => e.textContent === "power",
    );
    const load = Array.from(el.querySelectorAll("dt")).find(
      (e) => e.textContent === "Load",
    );
    if (!t || !load) return false;
    return (
      Math.abs(
        t.getBoundingClientRect().top - load.getBoundingClientRect().top,
      ) < 12
    );
  });
  expect(same).toBe(true);
});
