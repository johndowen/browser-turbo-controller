// biome-ignore-all lint/performance/useDomNodeTextContent: innerText is intended for rendered text in this script
// Real-browser PWA check (issue #14). Not part of `pnpm test`: needs Chromium and playwright-core,
// which are deliberately not dependencies. Usage: pnpm build, then in a folder with playwright-core installed:
//   node verify-pwa.mjs <path to>/packages/web/dist

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";

const PORT = 4173;
const URL = `http://localhost:${PORT}/`;
const root = process.argv[2];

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
    let filePath = path.join(root, request.url.split("?")[0]);
    if (filePath.endsWith("/")) filePath += "index.html";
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

async function bodyPreview(page) {
  const text = await page.locator("body").innerText();
  return text.slice(0, 80).replace(/\n/g, " ");
}

const browser = await chromium.launch({
  args: ["--enable-features=WebBluetooth"],
});
const context = await browser.newContext();
const page = await context.newPage();
page.on("pageerror", (error) => console.log("PAGEERROR", error.message));

await page.goto(URL);
await page.waitForFunction(async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  return !!registration?.active;
});
console.log("sw active; text:", await bodyPreview(page));

const cdp = await context.newCDPSession(page);
console.log(
  "installability:",
  JSON.stringify(await cdp.send("Page.getInstallabilityErrors")),
);
console.log(
  "manifest:",
  JSON.stringify((await cdp.send("Page.getAppManifest")).errors),
);
console.log(
  "bluetooth in page:",
  await page.evaluate(() => "bluetooth" in navigator),
);

await context.setOffline(true);
await page.reload();
await page.waitForTimeout(500);
console.log("offline reload text:", await bodyPreview(page));

const offlineTab = await context.newPage();
await offlineTab.goto(URL);
console.log("offline new tab text:", await bodyPreview(offlineTab));

await browser.close();
server.close();
