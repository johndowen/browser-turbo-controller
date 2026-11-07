// Real-browser PWA check (issue #14). Not part of `pnpm test`: needs Chromium and playwright-core,
// which are deliberately not dependencies. Usage: pnpm build, then in a folder with playwright-core installed:
//   node verify-pwa.mjs <path to>/packages/web/dist
import { chromium } from "playwright-core";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = process.argv[2];
const types = {".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".png":"image/png",".webmanifest":"application/manifest+json"};
const srv = http.createServer((q,r)=>{let p=path.join(root,q.url.split("?")[0]);if(p.endsWith("/"))p+="index.html";
 fs.readFile(p,(e,d)=>{if(e){r.writeHead(404);r.end();return;}r.writeHead(200,{"content-type":types[path.extname(p)]||"application/octet-stream"});r.end(d);});}).listen(4173);
const b = await chromium.launch({args:["--enable-features=WebBluetooth"]});
const ctx = await b.newContext(); const page = await ctx.newPage();
page.on("pageerror",e=>console.log("PAGEERROR",e.message));
await page.goto("http://localhost:4173/");
await page.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return !!r?.active;});
console.log("sw active; text:", (await page.locator("body").innerText()).slice(0,80).replace(/\n/g," "));
const cdp = await ctx.newCDPSession(page);
console.log("installability:", JSON.stringify(await cdp.send("Page.getInstallabilityErrors")));
console.log("manifest:", JSON.stringify((await cdp.send("Page.getAppManifest")).errors));
console.log("bluetooth in page:", await page.evaluate(()=>"bluetooth" in navigator));
await ctx.setOffline(true);
await page.reload(); await page.waitForTimeout(500);
console.log("offline reload text:", (await page.locator("body").innerText()).slice(0,80).replace(/\n/g," "));
const p2 = await ctx.newPage(); await p2.goto("http://localhost:4173/");
console.log("offline new tab text:", (await p2.locator("body").innerText()).slice(0,80).replace(/\n/g," "));
await b.close(); srv.close();
