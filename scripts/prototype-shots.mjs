// PROTOTYPE, throwaway: screenshots every screen in every ?variant= against a running dev server.
// Usage: node scripts/prototype-shots.mjs http://localhost:5174 [width]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:5173";
const width = Number(process.argv[3] ?? 1280);
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../shots/proto");
const fixture = path.join(here, "shots/fixture.json");
const NOW = new Date("2026-06-15T10:00:00Z");
const VARIANTS = (
  process.argv[4] ?? "current,night,paper,velodrome,studio"
).split(",");
const OPEN = {
  current: ".card--select",
  night: ".pv-tile",
  paper: ".pv-table td button",
  velodrome: ".pv-mini",
  studio: ".pv-split__detail >> text=Open",
};
const T = 5000;
const problems = [];
fs.mkdirSync(out, { recursive: true });

const btn = (page, name) =>
  page.getByRole("button", { name, exact: true }).first();

for (const v of VARIANTS) {
  const browser = await chromium.launch({ args: ["--no-sandbox"] });
  const ctx = await browser.newContext({
    viewport: { width, height: 850 },
    serviceWorkers: "block",
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error")
      problems.push(`${v}: console: ${m.text().slice(0, 300)}`);
  });
  page.on("pageerror", (e) =>
    problems.push(`${v}: pageerror: ${e.message.slice(0, 300)}`),
  );
  await page.addInitScript((offset) => {
    const Real = Date;
    const shifted = () => Real.now() + offset;
    class Shifted extends Real {
      constructor(...a) {
        super(...(a.length === 0 ? [shifted()] : a));
      }
      static now() {
        return shifted();
      }
    }
    globalThis.Date = Shifted;
  }, NOW.getTime() - Date.now());
  const shot = async (name) => {
    await page.waitForTimeout(700);
    await page.screenshot({
      path: path.join(out, `${name}-${v}-${width}.png`),
    });
  };
  const step = async (label, fn) => {
    try {
      await fn();
      return true;
    } catch (e) {
      problems.push(`${v}: ${label}: ${e.message.split("\n")[0]}`);
      return false;
    }
  };
  try {
    await page.goto(`${base}/?variant=current`);
    const welcome = page.getByRole("dialog", { name: "Getting started" });
    await welcome.waitFor({ timeout: T });
    await page.keyboard.press("Escape");
    await btn(page, "Settings").click({ timeout: T });
    await page.getByText("Data", { exact: true }).click({ timeout: T });
    await page.getByText("Backup, restore and delete").click({ timeout: T });
    await page.getByLabel("Backup file").setInputFiles(fixture, { timeout: T });
    await page
      .getByRole("dialog", { name: "Confirm" })
      .getByRole("button", { name: "OK" })
      .click({ timeout: T });
    await page.getByText(/^Restored\./).waitFor({ timeout: T });
    await page.goto(`${base}/?variant=${v}`);
    await page.waitForLoadState("networkidle");
    const nav = width >= 1024 ? ".sidebar" : ".bottom-menu, nav";
    const go = (name) =>
      page
        .locator(nav)
        .getByRole("button", { name })
        .first()
        .click({ timeout: T });
    await shot("1-workouts");
    for (const [i, s] of [
      [2, "Calendar"],
      [3, "Fitness"],
      [4, "Devices"],
      [5, "Settings"],
    ]) {
      if (await step(s, () => go(s))) await shot(`${i}-${s.toLowerCase()}`);
    }
    if (width >= 1024 && (await step("Help", () => go("Help & support"))))
      await shot("6-help");
    await step("back to workouts", () => go("Workouts"));
    if (
      await step("open detail", () =>
        page.locator(OPEN[v]).first().click({ timeout: T }),
      )
    ) {
      await shot("7-detail");
      if (
        await step("edit", async () => {
          const edit = page
            .getByRole("button", {
              name: /^(Edit|Save to Workout Library|Save a copy|Save copy)/,
            })
            .first();
          await edit.click({ timeout: T });
        })
      )
        await shot("8-after-edit-or-copy");
    }
    await page.goto(`${base}/?variant=${v}`);
    (await step("new workout", async () => {
      await page
        .getByRole("button", { name: /^New( Workout)?$/ })
        .first()
        .click({ timeout: T });
      await btn(page, "Blank").click({ timeout: T });
      await page
        .locator("#workout-text")
        .fill("Warm up\n-10m 58%\n-5m ramp 40-90%\n-10m 95%", { timeout: T })
        .catch(() => {});
    })) && (await shot("9-editor"));
    await step("back to workouts 3", () => go("Workouts"));
    await page.keyboard.press("Escape").catch(() => {});
    await page.goto(`${base}/?variant=${v}`);
    if (
      await step("open detail 2", () =>
        page.locator(OPEN[v]).first().click({ timeout: T }),
      )
    ) {
      if (
        await step("ride", () =>
          page
            .getByRole("button", { name: /^Ride( now)?$/ })
            .first()
            .click({ timeout: T }),
        )
      ) {
        await shot("a-preride");
        await step("sim", () =>
          btn(page, "Use simulated Turbo").click({ timeout: T }),
        );
        if (
          await step("start", () =>
            page
              .getByRole("button", { name: /Start Ride/ })
              .first()
              .click({ timeout: T }),
          )
        ) {
          await page.waitForTimeout(4000);
          await shot("b-ride");
        }
      }
    }
  } catch (e) {
    problems.push(`${v}: fatal: ${e.message.split("\n")[0]}`);
  } finally {
    await browser.close();
  }
}
console.log(problems.length ? problems.join("\n") : "no problems");
