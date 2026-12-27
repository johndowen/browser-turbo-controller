import { execSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { BLUETOOTH_ARGS, simulateHeartRateStrap } from "./shots/bluetooth.mjs";
import { chromiumPath } from "./shots/chromium.mjs";
import { installFakeBluetooth } from "./shots/fakeBluetooth.mjs";
import { pickShard } from "./shots/shard.mjs";
import { startState } from "./shots/startState.mjs";

const WIDTHS = [390, 1280];
const HEIGHT = 844;
const NOW = new Date("2026-06-15T10:00:00Z");
const SETTLE_MS = 600;
const STEP_TIMEOUT = 5000;
const here = path.dirname(new URL(import.meta.url).pathname);
const dist = path.resolve(here, "../packages/web/dist");
const outDir = path.resolve(here, "../shots");
const scenarioDir = path.join(here, "shots/scenarios");
const fixture = JSON.parse(
  fs.readFileSync(path.join(here, "shots/fixture.json"), "utf8"),
);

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
    const isScreenUrl = pathname.endsWith("/") || path.extname(pathname) === "";
    if (isScreenUrl) pathname = "/index.html";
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
  const executablePath = chromiumPath(chromium.executablePath());
  return chromium.launch({ args, executablePath });
}

function target(page, click) {
  return typeof click === "string"
    ? page
        .getByRole("button", { name: click, exact: true })
        .or(page.getByRole("link", { name: click, exact: true }))
        .first()
    : page.locator(click.css).first();
}

async function seed(page, rides) {
  const welcome = page.getByRole("dialog", { name: "Getting started" });
  const shown = await welcome
    .waitFor({ timeout: STEP_TIMEOUT })
    .then(() => true)
    .catch(() => false);
  if (shown) {
    await page.keyboard.press("Escape");
    await welcome.waitFor({ state: "hidden", timeout: STEP_TIMEOUT });
  }
  await page.evaluate(
    (rides) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("browser-turbo-controller");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("rideLines", "readwrite");
          const store = tx.objectStore("rideLines");
          for (const ride of rides)
            for (const [seq, line] of ride.lines.entries())
              store.put({ ride: ride.id, seq, line });
          tx.onerror = () => reject(tx.error);
          tx.oncomplete = () => resolve();
        };
      }),
    rides,
  );
  await page.reload();
}

async function routeHandshake(context, store) {
  await context.route("**/api/handshake?**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const key = `${url.searchParams.get("key")}:${url.searchParams.get("slot")}`;
    if (request.method() === "PUT") {
      store.set(key, request.postData() ?? "");
      return route.fulfill({ status: 204, body: "" });
    }
    if (request.method() === "DELETE") {
      store.delete(key);
      return route.fulfill({ status: 204, body: "" });
    }
    return store.has(key)
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: store.get(key),
        })
      : route.fulfill({ status: 404, body: "" });
  });
}

async function run(name, scenario, width, base, problems) {
  const browser = await launch(scenario.bluetooth ? BLUETOOTH_ARGS : []);
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT },
    serviceWorkers: "block",
  });
  const main = await context.newPage();
  let page = main;
  let remote = null;
  let frozen = null;
  const handshakes = new Map();
  await routeHandshake(context, handshakes);
  const where = `${name} @${width}`;
  const expected = scenario.expectCrash === true;
  const watch = (watched) => {
    watched.on("console", (m) => {
      if (m.location().url.includes("/api/handshake")) return;
      if (m.location().url.includes("/coach/")) return;
      if (m.type() === "error" && !expected)
        problems.push(`${where}: console error: ${m.text()}`);
    });
    watched.on("pageerror", (e) => {
      if (!expected) problems.push(`${where}: page error: ${e.message}`);
    });
  };
  watch(main);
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
  const start = startState(scenario);
  await page.addInitScript((items) => {
    for (const [k, v] of Object.entries(items))
      localStorage.setItem(k, JSON.stringify(v));
  }, start.localStorage);
  if (start.api) {
    if (scenario.fitnessDays) {
      start.api.fitness = { days: scenario.fitnessDays };
      start.api.records.settings.settings.push({
        key: "whatsNewSeen",
        value: "shots-seen",
        at: 1,
      });
    }
    await context.route("**/api/me", (r) => r.fulfill({ json: start.api.me }));
    await context.route("**/api/fitness", (r) =>
      r.fulfill({ json: start.api.fitness }),
    );
    for (const [key, json] of Object.entries(start.api.records))
      await context.route(`**/api/records-${key}**`, (r) =>
        r.fulfill({ json }),
      );
    await context.route("**/api/calendar**", (r) =>
      r.fulfill({ json: start.api.calendar }),
    );
    const rideId = fixture.savedRide.id;
    await context.route("**/api/records-rides**", async (r) => {
      const req = r.request();
      const url = new URL(req.url());
      if (req.method() === "GET" && url.searchParams.get("ride") === rideId)
        return r.fulfill({
          json: { analysis: fixture.savedRide.analysis, hasPower: true },
        });
      if (req.method() === "GET" && url.searchParams.get("stored") === rideId)
        return r.fulfill({ json: { lines: fixture.rides[0].lines } });
      if (req.method() === "DELETE") {
        const id = url.searchParams.get("id");
        const keep = (x) => x.id !== id;
        start.api.calendar.rides = start.api.calendar.rides.filter(keep);
        start.api.records.rides.rides =
          start.api.records.rides.rides.filter(keep);
      }
      if (
        req.method() === "GET" &&
        ["rideBests", "bands", "durability"].some((k) =>
          url.searchParams.has(k),
        )
      )
        return r.fulfill({ json: { rides: [] } });
      return r.fulfill({ json: start.api.records.rides });
    });
    await context.route("**/api/records-plans**", async (r) => {
      const req = r.request();
      const url = new URL(req.url());
      if (req.method() === "PUT") {
        const plan = req.postDataJSON();
        const swap = (list) => [
          ...list.filter((x) => x.date !== plan.date),
          plan,
        ];
        start.api.records.plans.plans = swap(start.api.records.plans.plans);
        start.api.calendar.plans = swap(start.api.calendar.plans);
      } else if (req.method() === "DELETE") {
        const date = url.searchParams.get("id");
        const keep = (x) => x.date !== date;
        start.api.records.plans.plans =
          start.api.records.plans.plans.filter(keep);
        start.api.calendar.plans = start.api.calendar.plans.filter(keep);
      }
      return r.fulfill({ json: start.api.records.plans });
    });
  }
  if (scenario.refuseStoragePersistence) {
    await page.addInitScript(() => {
      localStorage.removeItem("turbo.storageWarningShown");
      Object.defineProperty(navigator, "storage", {
        value: {
          persisted: async () => false,
          persist: async () => false,
          estimate: async () => ({ quota: 1e12 }),
        },
      });
    });
  }
  if (scenario.fakeSpotify) {
    await page.addInitScript((blocked) => {
      window.Spotify = {
        Player: class {
          addListener(event, fn) {
            if (event === "ready") setTimeout(() => fn({ device_id: "d" }), 0);
            if (event === "autoplay_failed" && blocked)
              setTimeout(() => fn({}), 300);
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
    }, scenario.fakeSpotify === "blocked");
    await page.route("https://api.spotify.com/**", (route) =>
      route.request().url().includes("/playlists/")
        ? route.fulfill({
            json: {
              items: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
                item: {
                  id: `${route.request().url().split("/playlists/")[1]?.split("/")[0]}-t${n}`,
                  name: `Song number ${n} with a rather long title`,
                  duration_ms: 240000,
                  artists: [{ name: `Artist ${n}` }],
                },
              })),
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
    if (scenario.seed !== false) await seed(page, start.rides);
    if (scenario.waitingRide) {
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const rides = indexedDB.open("browser-turbo-controller");
            rides.onerror = () => reject(rides.error);
            rides.onsuccess = () => {
              const cursor = rides.result
                .transaction("rideLines")
                .objectStore("rideLines")
                .openKeyCursor();
              cursor.onerror = () => reject(cursor.error);
              cursor.onsuccess = () => {
                const rideId = cursor.result?.key?.[0];
                if (typeof rideId !== "string")
                  return reject(new Error("no seeded Ride to wait"));
                const open = indexedDB.open(
                  "browser-turbo-controller-device-store",
                  1,
                );
                open.onupgradeneeded = () =>
                  open.result.createObjectStore("entries");
                open.onerror = () => reject(open.error);
                open.onsuccess = () => {
                  const tx = open.result.transaction("entries", "readwrite");
                  tx.objectStore("entries").put(
                    [{ id: rideId }],
                    "outbox:rides.sendQueue",
                  );
                  tx.oncomplete = () => resolve(undefined);
                  tx.onerror = () => reject(tx.error);
                };
              };
            };
          }),
      );
      await page.reload();
    }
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
      } else if (step.select !== undefined) {
        try {
          await page
            .locator(step.select.css)
            .first()
            .selectOption(step.select.value, { timeout: STEP_TIMEOUT });
        } catch {
          problems.push(
            `${where}: select target missing: ${JSON.stringify(step.select)}`,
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
      } else if (step.openRemote !== undefined) {
        const link = await main
          .locator(".remote-pairing__link")
          .getAttribute("href", { timeout: STEP_TIMEOUT });
        const phone = await browser.newContext({
          viewport: { width, height: HEIGHT },
          serviceWorkers: "block",
        });
        await routeHandshake(phone, handshakes);
        remote = await phone.newPage();
        watch(remote);
        await remote.goto(new URL(link, base).href);
      } else if (step.use !== undefined) {
        page = step.use === "remote" ? remote : main;
      } else if (step.freeze !== undefined) {
        frozen = main.evaluate((ms) => {
          const end = performance.now() + ms;
          while (performance.now() < end);
        }, step.freeze);
      } else if (step.thaw !== undefined) {
        await frozen;
      } else if (step.wait !== undefined) {
        await page.waitForTimeout(step.wait);
      } else if (step.shot !== undefined) {
        await page.waitForTimeout(SETTLE_MS);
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

const args = process.argv.slice(2);
const shardArg = args.find((a) => a.startsWith("--shard="));
const wanted = args.filter((a) => !a.startsWith("--shard="));
const files = pickShard(
  fs
    .readdirSync(scenarioDir)
    .filter((f) => f.endsWith(".json"))
    .filter(
      (f) => wanted.length === 0 || wanted.includes(f.replace(/\.json$/, "")),
    )
    .sort(),
  shardArg?.slice("--shard=".length),
);
if (files.length === 0) {
  console.error("No scenarios found.");
  process.exit(1);
}

if (!process.env.SHOTS_REUSE_BUILD)
  execSync("pnpm build", {
    stdio: "inherit",
    env: { ...process.env, VITE_CLERK_PUBLISHABLE_KEY: "pk_test_shots" },
  });
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/`;
const problems = [];
const startedAt = Date.now();
for (const file of files) {
  const name = file.replace(/\.json$/, "");
  const scenario = JSON.parse(
    fs.readFileSync(path.join(scenarioDir, file), "utf8"),
  );
  for (const width of WIDTHS) await run(name, scenario, width, base, problems);
}
server.close();
console.log(`Screenshots saved in ${outDir}`);
console.log(
  `shots wall time: ${((Date.now() - startedAt) / 1000).toFixed(1)}s (${files.length} scenarios)`,
);
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exit(1);
}
