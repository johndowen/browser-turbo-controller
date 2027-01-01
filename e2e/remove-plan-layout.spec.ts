import { expect, test } from "@playwright/test";
import { fakeAccount, layoutFaults } from "./helpers";

for (const width of [null, 1024, 1280, 1600]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`2384-S1 Remove plan fits its button ${width ?? "project width"} ${colorScheme}`, async ({
      page,
    }, info) => {
      const isDesktop = info.project.name === "desktop";
      test.skip(
        isDesktop ? width === null : width !== null,
        "width runs in its own project",
      );
      if (width) await page.setViewportSize({ width, height: 800 });
      await page.clock.install({ time: new Date("2026-11-02T12:00:00Z") });
      await page.emulateMedia({ colorScheme });
      await fakeAccount(page, {
        plans: [
          {
            date: "2026-11-04",
            name: "Sweet spot builder with a long name",
            text: "-1h 60%",
            load: 40,
            createdWith: "Claude for Desktop on a very long computer name",
            planName: "Build to spring",
          },
        ],
      });
      await page.goto("/calendar");
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        colorScheme,
      );
      const day = page.locator('[data-date="2026-11-04"]').first();
      await day.locator("summary").first().click();
      const button = day.getByRole("button", {
        name: "Remove rest of plan",
        exact: true,
      });

      await expect(button).toBeVisible();
      const fit = await button.evaluate((el) => ({
        sw: el.scrollWidth,
        cw: el.clientWidth,
      }));
      expect(fit.sw).toBeLessThanOrEqual(fit.cw + 1);
      const panel = button.locator(
        "xpath=ancestor::*[contains(@class,'day-menu__panel')][1]",
      );
      const panelBox = await panel.boundingBox();
      const btnBox = await button.boundingBox();
      const cwBox = await day.locator(".created-with").boundingBox();
      if (!panelBox || !btnBox || !cwBox) throw new Error("missing box");
      expect(btnBox.x).toBeGreaterThanOrEqual(panelBox.x - 0.5);
      expect(btnBox.x + btnBox.width).toBeLessThanOrEqual(
        panelBox.x + panelBox.width + 0.5,
      );
      expect(await layoutFaults(page)).toEqual([]);
    });
  }
}
