// PROTOTYPE, throwaway: contact sheets of shots/proto, one per screen.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const dir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../shots/proto",
);
const files = fs.readdirSync(dir).filter((f) => /-1280\.png$/.test(f));
const screens = [
  ...new Set(
    files.map((f) =>
      f.replace(/-(current|night|paper|velodrome|studio)-1280\.png$/, ""),
    ),
  ),
];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1940, height: 900 } });
for (const s of screens) {
  const imgs = ["current", "night", "paper", "velodrome", "studio"]
    .filter((v) => files.includes(`${s}-${v}-1280.png`))
    .map(
      (v) =>
        `<figure><figcaption>${s} · ${v}</figcaption><img src="${s}-${v}-1280.png"></figure>`,
    )
    .join("");
  fs.writeFileSync(
    path.join(dir, "sheet.html"),
    `<style>body{margin:0;background:#333;display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:6px;font:14px sans-serif;color:#fff}figure{margin:0}img{width:100%;display:block}</style>${imgs}`,
  );
  await page.goto(pathToFileURL(path.join(dir, "sheet.html")).href);
  await page.waitForLoadState("networkidle");
  await page.screenshot({
    path: path.join(dir, `sheet-${s}.png`),
    fullPage: true,
  });
}
await browser.close();
