// pnpm shots [scenario ...]: builds and serves the app, seeds scripts/shots/fixture.json through
// the app's own Settings restore, drives headless Chromium through scripts/shots/scenarios/*.json
// and saves PNGs at 390px and 1280px wide into shots/ (not committed). See scripts/shots/README.md.
// Exits non-zero on a console error, a missing click target or a failed restore.

import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { BLUETOOTH_ARGS, simulateHeartRateStrap } from "./shots/bluetooth.mjs";
import { installFakeBluetooth } from "./shots/fakeBluetooth.mjs";

const WIDTHS = [390, 1280];
const HEIGHT = 844;
const NOW = new Date("2026-06-15T10:00:00Z");
const SETTLE_MS = 600;
const STEP_TIMEOUT = 5000;
const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.resolve(here, "../packages/web/dist");
const outDir = path.resolve(here, "../shots");
const fixturePath = path.join(here, "shots/fixture.json");
const scenarioDir = path.join(here, "shots/scenarios");

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

function serve() {
  const server = http.createServer((request, response) => {
    let pathname = request.url.split("?")[0];
    if (pathname.endsWith("/")) pathname += "index.html";
    fs.readFile(path.join(dist, pathname), (error, data) => {
      if (error) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        "content-type":
          types[path.extname(pathname)] ?? "application/octet-stream",
      });
      response.end(data);
    });
  });
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server)),
  );
}

async function launch(extraArgs = []) {
  const args = ["--no-sandbox", ...extraArgs];
  try {
    return await chromium.launch({ args });
  } catch (error) {
    if (!/Executable doesn't exist/.test(String(error))) throw error;
    console.log("Chromium is missing: installing it (once).");
    execFileSync("pnpm", ["exec", "playwright-core", "install", "chromium"], {
      stdio: "inherit",
    });
    return chromium.launch({ args });
  }
}

function target(page, click) {
  return typeof click === "string"
    ? page
        .getByRole("button", { name: click, exact: true })
        .or(page.getByRole("link", { name: click, exact: true }))
        .first()
    : page.locator(click.css).first();
}

/** Loads the fixture through Settings > Data > Backup, restore and delete > Restore. */
async function seed(page) {
  // Fresh storage opens the Welcome popup over Home; closing it marks Welcome as seen.
  const welcome = page.getByRole("dialog", { name: "Getting started" });
  await welcome.waitFor({ timeout: STEP_TIMEOUT });
  await page.keyboard.press("Escape");
  await welcome.waitFor({ state: "hidden", timeout: STEP_TIMEOUT });
  await target(page, "Settings").click({ timeout: STEP_TIMEOUT });
  await page
    .getByText("Data", { exact: true })
    .click({ timeout: STEP_TIMEOUT });
  await page
    .getByText("Backup, restore and delete")
    .click({ timeout: STEP_TIMEOUT });
  await page
    .getByLabel("Backup file")
    .setInputFiles(fixturePath, { timeout: STEP_TIMEOUT });
  await page
    .getByRole("dialog", { name: "Confirm" })
    .getByRole("button", { name: "OK" })
    .click({ timeout: STEP_TIMEOUT });
  await page.getByText(/^Restored\./).waitFor({ timeout: STEP_TIMEOUT });
  await page.reload();
}

async function run(name, scenario, width, base, problems) {
  const browser = await launch(scenario.bluetooth ? BLUETOOTH_ARGS : []);
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT },
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const where = `${name} @${width}`;
  page.on("console", (m) => {
    if (m.type() === "error")
      problems.push(`${where}: console error: ${m.text()}`);
  });
  page.on("pageerror", (e) =>
    problems.push(`${where}: page error: ${e.message}`),
  );
  // Shift Date only (timers and animation frames stay real) so "today" is the same every run.
  await page.addInitScript((offset) => {
    const Real = Date;
    const shifted = () => Real.now() + offset;
    class Shifted extends Real {
      constructor(...args) {
        super(...(args.length === 0 ? [shifted()] : args));
      }
      static now() {
        return shifted();
      }
    }
    globalThis.Date = Shifted;
  }, NOW.getTime() - Date.now());
  if (scenario.localStorage)
    await page.addInitScript((items) => {
      for (const [k, v] of Object.entries(items))
        localStorage.setItem(k, JSON.stringify(v));
    }, scenario.localStorage);
  if (scenario.fakeSpotify) {
    // A Web Playback SDK that always works and a playlist API with long tracks.
    await page.addInitScript(() => {
      window.Spotify = {
        Player: class {
          addListener(event, fn) {
            if (event === "ready") setTimeout(() => fn({ device_id: "d" }), 0);
          }
          connect() {
            return Promise.resolve(true);
          }
          disconnect() {}
          pause() {
            return Promise.resolve();
          }
          resume() {
            return Promise.resolve();
          }
          setVolume() {
            return Promise.resolve();
          }
          activateElement() {
            return Promise.resolve();
          }
        },
      };
    });
    await page.route("https://api.spotify.com/**", (route) =>
      route.request().url().includes("/playlists/")
        ? route.fulfill({
            json: {
              items: [
                { track: { id: "t1", duration_ms: 240000 } },
                { track: { id: "t2", duration_ms: 240000 } },
              ],
              next: null,
            },
          })
        : route.fulfill({ status: 204, body: "" }),
    );
  }
  if (scenario.fakeBluetooth)
    await page.addInitScript(
      installFakeBluetooth,
      scenario.fakeBluetooth.devices,
    );
  try {
    if (scenario.bluetooth === "heart-rate-strap")
      await simulateHeartRateStrap(browser, page);
    await page.goto(base + (scenario.start ?? ""));
    if (scenario.seed !== false) await seed(page);
    await page.waitForLoadState("networkidle");
    for (const step of scenario.steps) {
      if (step.click !== undefined) {
        try {
          await target(page, step.click).click({ timeout: STEP_TIMEOUT });
        } catch {
          problems.push(
            `${where}: click target missing: ${JSON.stringify(step.click)}`,
          );
          return;
        }
      } else if (step.type !== undefined) {
        try {
          await page
            .locator(step.type.css)
            .first()
            .fill(step.type.text, { timeout: STEP_TIMEOUT });
        } catch {
          problems.push(
            `${where}: type target missing: ${JSON.stringify(step.type)}`,
          );
          return;
        }
      } else if (step.drop !== undefined || step.restore !== undefined) {
        const [call, device] =
          step.drop !== undefined
            ? ["__fakeBluetoothDrop", step.drop]
            : ["__fakeBluetoothRestore", step.restore];
        await page.evaluate(([c, d]) => window[c](d), [call, device]);
      } else if (step.adapter !== undefined) {
        await page.evaluate(
          (up) => window.__fakeBluetoothAdapter(up),
          step.adapter,
        );
      } else if (step.wait !== undefined) {
        await page.waitForTimeout(step.wait);
      } else if (step.shot !== undefined) {
        await page.waitForTimeout(SETTLE_MS); // let screen transitions finish
        await page.screenshot({
          path: path.join(outDir, `${step.shot}-${width}.png`),
          fullPage: true,
        });
      }
    }
  } catch (error) {
    problems.push(
      `${where}: ${error.message.split("\n").slice(0, 6).join(" | ")}`,
    );
  } finally {
    await browser.close();
  }
}

const wanted = process.argv.slice(2);
const files = fs
  .readdirSync(scenarioDir)
  .filter((f) => f.endsWith(".json"))
  .filter(
    (f) => wanted.length === 0 || wanted.includes(f.replace(/\.json$/, "")),
  )
  .sort();
if (files.length === 0) {
  console.error("No scenarios found.");
  process.exit(1);
}

execSync("pnpm build", { stdio: "inherit" });
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/`;
const problems = [];
for (const file of files) {
  const name = file.replace(/\.json$/, "");
  const scenario = JSON.parse(
    fs.readFileSync(path.join(scenarioDir, file), "utf8"),
  );
  for (const width of WIDTHS) await run(name, scenario, width, base, problems);
}
server.close();
console.log(`Screenshots saved in ${outDir}`);
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exit(1);
}
