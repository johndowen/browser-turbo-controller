// biome-ignore-all lint/performance/useDomNodeTextContent: innerText is intended for rendered text in this script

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
