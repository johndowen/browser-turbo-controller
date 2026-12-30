import { expect, test } from "@playwright/test";
import { fakeAccount, layoutFaults } from "./helpers";

const base = {
  durationSeconds: 1800,
  load: 40,
  source: "power",
  lines: ["{}"],
};

for (const width of [1024, 1280, 1600]) {
  test(`2317-S1 at ${width} the saved dot sits right beside the ⋮ button`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.clock.install({ time: new Date("2026-11-02T12:00:00Z") });
    await fakeAccount(page, {
      rides: [
        {
          ...base,
          id: "long",
          name: "z6 10 x 1min over-unders with a long name",
          startedAt: Date.parse("2026-11-01T10:00:00Z"),
        },
        {
          ...base,
          id: "short",
          name: "Easy",
          startedAt: Date.parse("2026-10-30T10:00:00Z"),
        },
      ],
    });
    await page.goto("/calendar");
    for (const name of ["z6 10 x 1min over-unders with a long name", "Easy"]) {
      const host = page.locator(".ride-menu-host").filter({
        has: page.getByRole("button", { name: `Actions for ${name}` }),
      });
      const dot = await host.locator(".sync-dot").boundingBox();
      const btn = await host.locator(".ride-menu-button").boundingBox();
      const title = await host.locator(".ride-card-title > b").boundingBox();
      if (!dot || !btn || !title) throw new Error("missing box");
      const mid = dot.y + dot.height / 2;
      expect(mid).toBeGreaterThanOrEqual(btn.y);
      expect(mid).toBeLessThanOrEqual(btn.y + btn.height);
      expect(dot.x + dot.width).toBeLessThanOrEqual(btn.x + 0.5);
      expect(btn.x - (dot.x + dot.width)).toBeLessThanOrEqual(16);
      expect(title.x + title.width).toBeLessThanOrEqual(dot.x + 0.5);
    }
    expect(await layoutFaults(page)).toEqual([]);
  });
}
