import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const manifest = JSON.parse(read("../public/manifest.webmanifest")) as {
  name: string;
  short_name: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; purpose?: string }[];
};
const html = read("../index.html");
const darkBg = /:root\[data-theme="dark"\][^{]*\{[^}]*--color-bg:\s*(#\w+)/.exec(read("./tokens.css"))?.[1];

function pngSize(file: string): [number, number] {
  const b = readFileSync(new URL(`../public/${file}`, import.meta.url));
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe("app identity", () => {
  it("shows the name in the title, manifest and header", () => {
    expect(html).toContain(`<title>${manifest.name}</title>`);
    expect(manifest.short_name).toBe(manifest.name);
    expect(read("./App.tsx")).toContain(`<h1>${manifest.name}</h1>`);
  });

  it("has no Strava or other brand words in the name", () => {
    expect(manifest.name).not.toMatch(/strava|garmin|zwift|wahoo|trainerroad/i);
  });

  it("ships real PNG icons at 192 and 512, plus a maskable one", () => {
    for (const icon of manifest.icons.filter((i) => i.src.endsWith(".png"))) {
      const [w, h] = icon.sizes.split("x").map(Number);
      expect(pngSize(icon.src)).toEqual([w, h]);
    }
    const sizes = manifest.icons.map((i) => `${i.sizes}:${i.purpose}`);
    expect(sizes).toContain("192x192:any");
    expect(sizes).toContain("512x512:any");
    expect(sizes).toContain("512x512:maskable");
  });

  it("has a favicon and touch icon", () => {
    expect(html).toContain('rel="icon" href="./icon.svg"');
    expect(html).toContain('rel="apple-touch-icon"');
  });

  it("uses the dark theme background for splash and theme colours", () => {
    expect(darkBg).toBeDefined();
    expect(manifest.background_color).toBe(darkBg);
    expect(manifest.theme_color).toBe(darkBg);
    expect(html).toContain(`name="theme-color" content="${darkBg}"`);
  });
});
