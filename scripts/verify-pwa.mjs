// biome-ignore-all lint/performance/useDomNodeTextContent: innerText is intended for rendered text in this script
// Real-browser PWA check (issues #14, #103). Run by the "Browser check" CI job; exits non-zero on failure.
// Needs Chromium: locally `pnpm exec playwright-core install chromium`, then
//   pnpm build && pnpm verify:pwa
// Optional argument: path to the built app (default packages/web/dist).

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";

const PORT = 4173;
const URL = `http://localhost:${PORT}/`;
const root = path.resolve(process.argv[2] ?? "packages/web/dist");

const contentTypes = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

const server = http
  .createServer((request, response) => {
    // Decide on the URL, not the joined path: on Windows the joined path uses backslashes.
    let pathname = request.url.split("?")[0];
    if (pathname.endsWith("/")) pathname += "index.html";
    const filePath = path.join(root, pathname);
    fs.readFile(filePath, (error, data) => {
      if (error) {
        response.writeHead(404);
        response.end();
        return;
      }
      const contentType =
        contentTypes[path.extname(filePath)] || "application/octet-stream";
      response.writeHead(200, { "content-type": contentType });
      response.end(data);
    });
  })
  .listen(PORT);

const failures = [];
function check(name, ok, detail = "") {
  console.log(
    `${ok ? "PASS" : "FAIL"}: ${name}${detail ? ` (${detail})` : ""}`,
  );
  if (!ok) failures.push(name);
}

async function bodyText(page) {
  return (await page.locator("body").innerText()).trim();
}

let browser;
try {
  browser = await chromium.launch({
    args: ["--enable-features=WebBluetooth"],
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(URL);
  await page.waitForFunction(
    async () => {
      // "activated" only happens after install finished filling the shell cache;
      // "active" alone can be true while the cache is still empty.
      const registration = await navigator.serviceWorker.getRegistration();
      return registration?.active?.state === "activated";
    },
    undefined,
    { timeout: 30000 },
  );
  check("service worker active", true);
  const onlineText = await bodyText(page);
  check("app renders online", onlineText.length > 0);

  const cdp = await context.newCDPSession(page);
  const installability = await cdp.send("Page.getInstallabilityErrors");
  check(
    "installable with no errors",
    installability.installabilityErrors.length === 0,
    JSON.stringify(installability.installabilityErrors),
  );
  const manifest = await cdp.send("Page.getAppManifest");
  check(
    "manifest has no errors",
    manifest.errors.length === 0 && !!manifest.data,
    JSON.stringify(manifest.errors),
  );
  check(
    "no page errors online",
    pageErrors.length === 0,
    pageErrors.join("; "),
  );

  // Visit again, online, until the worker controls the page (Chrome takes a few visits
  // after activation to start routing navigations through it), then visit offline.
  // Navigate with goto: Playwright's page.reload() skips the service worker.
  let controlled = false;
  for (let visit = 0; visit < 20 && !controlled; visit++) {
    await page.goto(URL);
    controlled = await page.evaluate(
      () => !!navigator.serviceWorker.controller,
    );
    if (!controlled) await page.waitForTimeout(250);
  }
  check("service worker controls the page", controlled);

  await context.setOffline(true);
  await page.goto(URL);
  await page.waitForTimeout(500);
  check("reload offline renders the app", (await bodyText(page)).length > 0);

  const offlineTab = await context.newPage();
  await offlineTab.goto(URL);
  check(
    "new tab offline renders the app",
    (await bodyText(offlineTab)).length > 0,
  );
  check(
    "no page errors offline",
    pageErrors.length === 0,
    pageErrors.join("; "),
  );
} catch (error) {
  check("browser check ran to completion", false, String(error));
} finally {
  await browser?.close();
  server.close();
}

if (failures.length > 0) {
  console.error(`Browser check failed: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("Browser check passed");
