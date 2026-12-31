import { expect, test } from "@playwright/test";
import { WHATS_NEW } from "../packages/web/src/whatsNew";
import { completeSetup, fakeAccount, mainMenu } from "./helpers";

const first = WHATS_NEW[0];
if (!first) throw new Error("WHATS_NEW is empty");

test("2074-S5 Got it keeps What's new away on every device", async ({
  page,
}) => {
  await fakeAccount(page, {
    whatsNewSeen: false,
    days: [{ date: first.date, load: 40, fitness: 10, fatigue: 10, form: 0 }],
  });
  const puts: unknown[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/api/records-settings"))
      puts.push(JSON.parse(r.postData() ?? "{}"));
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "What's new" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(first.text);
  await dialog.getByRole("button", { name: "Got it" }).click();
  await expect(dialog).toBeHidden();
  expect(puts).toEqual([
    expect.objectContaining({ key: "whatsNewSeen", value: first.id }),
  ]);
  const settings = page.waitForResponse(
    (r) =>
      r.url().includes("/api/records-settings") &&
      r.request().method() === "GET",
  );
  await page.goto("/");
  await settings;
  await expect(page.getByRole("navigation").first()).toBeVisible();
  await expect(dialog).toBeHidden();
});

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
];

async function checkFit(
  page: import("@playwright/test").Page,
  size: { width: number; height: number },
) {
  const dialog = page.getByRole("dialog", { name: "What's new" });
  await expect(dialog).toBeVisible();
  await dialog.evaluate((d) =>
    Promise.all(d.getAnimations().map((a) => a.finished)),
  );
  const r = await dialog.evaluate(
    (d, win) => {
      const box = (e: Element) => {
        const b = e.getBoundingClientRect();
        return { t: b.top, l: b.left, b: b.bottom, r: b.right, w: b.width };
      };
      const h2 = d.querySelector("h2");
      if (!h2) throw new Error("no h2");
      const got = [...d.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Got it",
      );
      if (!got) throw new Error("no Got it");
      const li = d.querySelector("li");
      if (!li) throw new Error("no li");
      let s: Element | null = li;
      while (s && !["auto", "scroll"].includes(getComputedStyle(s).overflowY))
        s = s.parentElement;
      const inside = (b: ReturnType<typeof box>) =>
        b.t >= 0 && b.l >= 0 && b.b <= win.h && b.r <= win.w;
      const lis = [...d.querySelectorAll("li")];
      const uls = [...d.querySelectorAll("ul")];
      const cw = (e: Element) => {
        const c = getComputedStyle(e);
        return (
          e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)
        );
      };
      const left0 = lis[0]?.getBoundingClientRect().left ?? 0;
      return {
        dialogIn: inside(box(d)),
        h2In: inside(box(h2)),
        gotIn: inside(box(got)),
        dialogNoScroll: d.scrollHeight <= d.clientHeight,
        scrollerIsDialog: s === d,
        scrollerHasH2: !!s?.contains(h2),
        scrollerHasGot: !!s?.contains(got),
        width: box(d).w,
        liOk: lis.every((l) => {
          const ul = l.closest("ul");
          if (!ul) return false;
          return (
            Math.abs(l.getBoundingClientRect().left - left0) <= 1 &&
            Math.abs(l.getBoundingClientRect().width - cw(ul)) <= 1
          );
        }),
        ulOk: uls.every(
          (u) =>
            Math.abs(
              u.getBoundingClientRect().width - (s?.clientWidth ?? -1),
            ) <= 1,
        ),
        overflows: s ? s.scrollHeight > s.clientHeight : false,
        count: lis.length,
      };
    },
    { w: size.width, h: size.height },
  );
  expect(r.dialogIn).toBe(true);
  expect(r.h2In).toBe(true);
  expect(r.gotIn).toBe(true);
  expect(r.dialogNoScroll).toBe(true);
  expect(r.scrollerIsDialog).toBe(false);
  expect(r.scrollerHasH2).toBe(false);
  expect(r.scrollerHasGot).toBe(false);
  expect(
    Math.abs(
      r.width -
        (size.width < 1024 ? size.width : Math.min(960, size.width - 32)),
    ),
  ).toBeLessThanOrEqual(1);
  expect(r.liOk).toBe(true);
  expect(r.ulOk).toBe(true);
  return r;
}

for (const size of SIZES) {
  const at = `${size.width} x ${size.height}`;
  test(`2261-S1 What's new fits the window at ${at}`, async ({ page }) => {
    await page.setViewportSize(size);
    await fakeAccount(page, {
      whatsNewSeen: false,
      days: [{ date: first.date, load: 40, fitness: 10, fatigue: 10, form: 0 }],
    });
    await page.goto("/");
    await checkFit(page, size);
  });

  test(`2261-S2 Settings shows the whole list and the keyboard scrolls it at ${at}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await fakeAccount(page);
    await completeSetup(page);
    await mainMenu(page).getByRole("button", { name: "Settings" }).click();
    await page.getByText("What's new", { exact: true }).click();
    await page.getByRole("button", { name: "Show what's new" }).click();
    const r = await checkFit(page, size);
    expect(r.count).toBe(WHATS_NEW.length);
    expect(r.overflows).toBe(true);
    const dialog = page.getByRole("dialog", { name: "What's new" });
    const list = dialog.locator(".whats-new__list");
    await expect(list).toBeFocused();
    await page.keyboard.press("End");
    await expect
      .poll(() => list.evaluate((e) => e.scrollTop))
      .toBeGreaterThan(0);
    await checkFit(page, size);
  });
}

test("2295-S4 What's new opens without a frame and the keyboard shows one", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeAccount(page, {
    whatsNewSeen: false,
    days: [{ date: first.date, load: 40, fitness: 10, fatigue: 10, form: 0 }],
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "What's new" });
  await expect(dialog).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          !!document.activeElement?.closest(
            '[role="dialog"][aria-label="What\'s new"]',
          ),
      ),
    )
    .toBe(true);
  const opened = await page.evaluate(() => {
    const a = document.activeElement;
    return {
      inDialog: !!a?.closest('[role="dialog"][aria-label="What\'s new"]'),
      outline: a ? getComputedStyle(a).outlineStyle : "",
    };
  });
  expect(opened.inDialog).toBe(true);
  expect(opened.outline).toBe("none");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const after = await page.evaluate(() => {
    const a = document.activeElement;
    return {
      isList: a?.classList.contains("whats-new__list") ?? false,
      outline: a ? getComputedStyle(a).outlineStyle : "none",
    };
  });
  expect(after.isList).toBe(true);
  expect(after.outline).not.toBe("none");
  await expect(dialog.locator(".whats-new__item").first()).toContainText(
    first.title ?? "",
  );
});

const FIRST_DATE = first.date;

async function openSheet(page: import("@playwright/test").Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await fakeAccount(page, {
    whatsNewSeen: false,
    days: [
      {
        date: FIRST_DATE,
        load: 40,
        fitness: 10,
        fatigue: 10,
        form: 0,
      },
    ],
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "What's new" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("2302-S2 on a phone What's new is a bottom sheet and on a computer a card", async ({
  page,
}) => {
  const dialog = await openSheet(page);
  await dialog.evaluate((d) =>
    Promise.all(d.getAnimations().map((a) => a.finished)),
  );
  const r = await dialog.evaluate((d) => {
    const b = d.getBoundingClientRect();
    const s = getComputedStyle(d);
    const list = d.querySelector(".whats-new__list");
    if (!list) throw new Error("no list");
    const last = list.lastElementChild?.getBoundingClientRect();
    const lb = list.getBoundingClientRect();
    const pad = Number.parseFloat(getComputedStyle(list).paddingBottom);
    const btn = d
      .querySelector(".whats-new__actions .btn")
      ?.getBoundingClientRect();
    return {
      left: b.left,
      right: b.right,
      bottom: b.bottom,
      top: b.top,
      tl: s.borderTopLeftRadius,
      tr: s.borderTopRightRadius,
      bl: s.borderBottomLeftRadius,
      br: s.borderBottomRightRadius,
      fits: list.scrollHeight <= list.clientHeight,
      gap: lb.bottom - pad - (last?.bottom ?? 0),
      btn: btn?.bottom ?? 0,
    };
  });
  expect(Math.abs(r.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.right - 390)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.bottom - 844)).toBeLessThanOrEqual(1);
  expect(r.top).toBeGreaterThan(0);
  expect([r.tl, r.tr, r.bl, r.br]).toEqual(["22px", "22px", "0px", "0px"]);
  expect(r.fits).toBe(true);
  expect(Math.abs(r.gap)).toBeLessThanOrEqual(1);
  expect(r.btn).toBeLessThanOrEqual(821);
  await page.setViewportSize({ width: 1366, height: 768 });
  const w = await dialog.evaluate((d) => {
    const b = d.getBoundingClientRect();
    const s = getComputedStyle(d);
    return {
      width: b.width,
      cx: b.left + b.width / 2,
      cy: b.top + b.height / 2,
      radii: [
        s.borderTopLeftRadius,
        s.borderTopRightRadius,
        s.borderBottomLeftRadius,
        s.borderBottomRightRadius,
      ],
    };
  });
  expect(w.width).toBe(960);
  expect(Math.abs(w.cx - 683)).toBeLessThanOrEqual(1);
  expect(Math.abs(w.cy - 384)).toBeLessThanOrEqual(1);
  expect(w.radii).toEqual(["12px", "12px", "12px", "12px"]);
});

test("2302-S3 the sheet slides up and reduced motion shows it still", async ({
  page,
}) => {
  const dialog = await openSheet(page);
  expect(await dialog.evaluate((d) => getComputedStyle(d).animationName)).toBe(
    "whats-new-up",
  );
});

test("2302-S3 reduced motion shows the sheet without moving", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const dialog = await openSheet(page);
  const r = await dialog.evaluate((d) => ({
    name: getComputedStyle(d).animationName,
    count: d.getAnimations().length,
    bottom: d.getBoundingClientRect().bottom,
  }));
  expect(r.name).toBe("none");
  expect(r.count).toBe(0);
  expect(Math.abs(r.bottom - 844)).toBeLessThanOrEqual(1);
});
