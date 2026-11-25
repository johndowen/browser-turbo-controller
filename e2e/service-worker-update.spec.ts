import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test } from "@playwright/test";
import { buildServiceWorker } from "../packages/web/src/serviceWorker";

test.use({ serviceWorkers: "allow" });

const types: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

const listFiles = (dir: string, prefix = ""): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? listFiles(join(dir, e.name), `${prefix}${e.name}/`)
      : [`${prefix}${e.name}`],
  );
function deploy(root: string, version: string) {
  const index = readFileSync(join(root, "index.html"), "utf8").replace(
    /<p id="version-marker">.*?<\/p>/,
    "",
  );
  writeFileSync(
    join(root, "index.html"),
    index.replace("</body>", `<p id="version-marker">${version}</p></body>`),
  );
  writeFileSync(join(root, `${version}.txt`), version);
  writeFileSync(
    join(root, "sw.js"),
    buildServiceWorker(listFiles(root).filter((f) => f !== "sw.js")),
  );
}

test("a normal reload shows a newly deployed version, and it still opens offline", async ({
  page,
  context,
}) => {
  const root = mkdtempSync(join(tmpdir(), "deploy-"));
  cpSync("packages/web/dist", root, { recursive: true });
  deploy(root, "VERSION-1");
  const server: Server = createServer((req, res) => {
    let path = (req.url ?? "/").split("?")[0] ?? "/";
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = readFileSync(join(root, path));
      res.writeHead(200, {
        "content-type": types[extname(path)] ?? "application/octet-stream",
        "cache-control": "no-cache",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  try {
    await page.goto(`http://127.0.0.1:${port}/`);
    await expect(page.locator("#version-marker")).toHaveText("VERSION-1");
    await page.evaluate(() => navigator.serviceWorker.ready);

    deploy(root, "VERSION-2");
    await page.reload();
    await expect(page.locator("#version-marker")).toHaveText("VERSION-2");
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            for (const key of await caches.keys())
              if (await (await caches.open(key)).match("VERSION-2.txt"))
                return true;
            return false;
          }),
        { timeout: 30_000 },
      )
      .toBe(true);
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const reg = await navigator.serviceWorker.getRegistration();
            return !reg?.installing && !reg?.waiting && reg?.active?.state;
          }),
        { timeout: 30_000 },
      )
      .toBe("activated");
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator("#version-marker")).toHaveText("VERSION-2");
  } finally {
    server.close();
  }
});
