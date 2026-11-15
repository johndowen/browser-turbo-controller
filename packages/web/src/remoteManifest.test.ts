import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const publicFile = (name: string) =>
  new URL(`../public/${name}`, import.meta.url);
const manifest = JSON.parse(
  readFileSync(publicFile("remote.webmanifest"), "utf8"),
);

describe("Remote web app manifest", () => {
  it("opens on the Remote page, not the main app", () => {
    expect(manifest.start_url).toBe("./remote.html");
    expect(manifest.display).toBe("standalone");
  });

  it("has its own name, distinct from the main app", () => {
    const main = JSON.parse(
      readFileSync(publicFile("manifest.webmanifest"), "utf8"),
    );
    expect(manifest.name).toBe("Lactic Lair Remote");
    expect(manifest.name).not.toBe(main.name);
  });

  it("points at icons that exist", () => {
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons)
      expect(existsSync(publicFile(icon.src))).toBe(true);
  });

  it("is linked from the Remote page", () => {
    const html = readFileSync(
      new URL("../remote.html", import.meta.url),
      "utf8",
    );
    expect(html).toContain('rel="manifest" href="./remote.webmanifest"');
  });
});
