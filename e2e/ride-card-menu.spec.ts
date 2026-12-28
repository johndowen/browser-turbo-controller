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

const weekDay = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset);
  return d.setHours(8, 0, 0, 0);
};

const daysSinceMonday = () => (new Date().getDay() + 6) % 7;

const openCalendar = async (
  page: Page,
  size: { width: number; height: number },
) => {
  await page.setViewportSize(size);
  await completeSetup(page);
  await seed(
    page,
    "card-first",
    size.width < 600 ? weekDay(daysSinceMonday()) : weekDay(0),
  );
  await seed(
    page,
    "card-last",
    size.width < 600 ? weekDay(daysSinceMonday()) : weekDay(6),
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
    const outerBox = () =>
      card.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return {
          left:
            r.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth),
          right:
            r.right -
            parseFloat(s.paddingRight) -
            parseFloat(s.borderRightWidth),
        };
      });
    for (const sel of ["svg:not(.icon)", ".card__facts"]) {
      await expect
        .poll(
          async () => {
            const [outer, inner] = await Promise.all([outerBox(), box(sel)]);
            return Math.max(
              Math.abs(inner.left - outer.left),
              Math.abs(inner.right - outer.right),
            );
          },
          { message: `${sel} spans the card's inner width` },
        )
        .toBeLessThan(2);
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
      expect(hit).toEqual([true, true, true, true]);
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
  await expect
    .poll(() => tag.evaluate((el) => el.getClientRects().length))
    .toBe(1);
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

const PHONE = { width: 390, height: 800 };

test("2160-S3 the phone Ride card is large, with its numbers and 28px between cards", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  const card = page.locator(".calendar-day .calendar-phone-ride").first();
  const css = (sel: string, prop: string) =>
    card
      .locator(sel)
      .first()
      .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  const own = (prop: string) =>
    card.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  expect(await own("border-top-width")).toBe("0px");
  expect(await own("padding-left")).toBe("20px");
  expect(await own("padding-right")).toBe("20px");
  expect(await css(".ride-card-title b", "font-size")).toBe("24px");
  expect((await card.locator("svg.calendar-graph").boundingBox())?.height).toBe(
    150,
  );
  for (const dd of await card.locator(".ride-card-numbers dd").all()) {
    expect(await dd.evaluate((e) => getComputedStyle(e).fontSize)).toBe("26px");
    expect(await dd.evaluate((e) => getComputedStyle(e).fontWeight)).toBe(
      "600",
    );
  }
  for (const [theme, colour] of [
    ["dark", "rgb(154, 161, 180)"],
    ["light", "rgb(84, 93, 112)"],
  ] as const) {
    await page.evaluate(
      (t) => document.documentElement.setAttribute("data-theme", t),
      theme,
    );
    for (const dt of await card.locator(".ride-card-numbers dt").all()) {
      expect(await dt.evaluate((e) => getComputedStyle(e).fontSize)).toBe(
        "14px",
      );
      expect(await dt.evaluate((e) => getComputedStyle(e).color)).toBe(colour);
    }
  }
  const hosts = page.locator(".calendar-day .ride-menu-host");
  const a = await hosts.nth(0).boundingBox();
  const b = await hosts.nth(1).boundingBox();
  if (!a || !b) throw new Error("no Ride boxes");
  expect(b.y - (a.y + a.height)).toBe(28);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(await layoutFaults(page)).toEqual([]);
});

test("2160-S4 tapping the phone Ride card opens the Ride; the menu button still opens the menu", async ({
  page,
}) => {
  await openCalendar(page, PHONE);
  const menu = page.getByRole("menu", { name: "Actions for Sweet" });
  await expect(menu).toHaveCount(0);
  await page.locator(".calendar-day .calendar-phone-ride").first().click();
  await expect(page.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Back" }).click();
  await page.getByRole("button", { name: "Actions for Sweet" }).first().click();
  await expect(menu.getByRole("menuitem")).toHaveText([
    "Open",
    "Ride today",
    "Download .fit",
    "Upload to intervals.icu",
    "Strava upload page",
    "Delete…",
  ]);
});
