import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

const types: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

const screens = ["workouts", "calendar", "fitness", "devices", "settings"];

async function serveApp(
  redirectIndex = false,
): Promise<{ server: Server; origin: string }> {
  const root = mkdtempSync(join(tmpdir(), "offline-"));
  cpSync("packages/web/dist", root, { recursive: true });
  const server = createServer((req, res) => {
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    if (redirectIndex && path === "/index.html") {
      res.writeHead(307, { location: "/" }).end();
      return;
    }
    const file =
      path.endsWith("/") || !extname(path)
        ? join(root, "index.html")
        : join(root, path);
    try {
      const body = readFileSync(file);
      res.writeHead(200, {
        "content-type": types[extname(file)] ?? "application/octet-stream",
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
  return { server, origin: `http://127.0.0.1:${port}` };
}

for (const screen of screens) {
  test(`/${screen} opened by its address works offline once the app has loaded`, async ({
    page,
    context,
  }) => {
    const { server, origin } = await serveApp();
    try {
      await page.goto(`${origin}/${screen}`);
      await page.evaluate(() => navigator.serviceWorker.ready);
      await expect
        .poll(() => page.evaluate(async () => (await caches.keys()).length > 0))
        .toBe(true);
      await page.reload();
      await context.setOffline(true);
      await page.goto(`${origin}/${screen}`);
      await expect(page).toHaveURL(new RegExp(`/${screen}$`));
      await expect(page.locator("#root")).not.toBeEmpty();
    } finally {
      server.close();
    }
  });
}

test("2248-S1 a host that redirects /index.html still leaves a clean saved copy that opens offline after a reload", async ({
  page,
  context,
}) => {
  const { server, origin } = await serveApp(true);
  try {
    await page.goto(`${origin}/`);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(async () =>
      (await caches.keys()).some((k) => k.startsWith("app-shell-")),
    );
    await page.reload();
    const redirected = await page.evaluate(async () => {
      const name = (await caches.keys()).find((k) =>
        k.startsWith("app-shell-"),
      );
      const hit = name
        ? await (await caches.open(name)).match("index.html")
        : undefined;
      return hit ? hit.redirected : "missing";
    });
    expect(redirected).toBe(false);
    await context.setOffline(true);
    await page.goto(`${origin}/`);
    await expect(page.locator("#root")).not.toBeEmpty();
    await page.goto(`${origin}/calendar`);
    expect(page.url().endsWith("/calendar")).toBe(true);
    await expect(page.locator("#root")).not.toBeEmpty();
  } finally {
    server.close();
  }
});
