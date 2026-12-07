import { expect, type Page, test } from "@playwright/test";
import { completeSetup, openSimulatedRide, saveWorkout } from "./helpers";

async function openRide(page: Page) {
  await completeSetup(page);
  await saveWorkout(page, "Controls row", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
}

for (const width of [390, 1280]) {
  test(`1022-S2 Discard… is last, 24px from Finish with a divider at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 720 });
    await openRide(page);
    const bar = page.getByRole("region", {
      name: "Ride controls",
      exact: true,
    });
    const finish = await bar
      .getByRole("button", { name: "Finish", exact: true })
      .boundingBox();
    const discard = await bar
      .getByRole("button", { name: "Discard…", exact: true })
      .boundingBox();
    expect(finish).not.toBeNull();
    expect(discard).not.toBeNull();
    expect(
      (discard?.x ?? 0) - ((finish?.x ?? 0) + (finish?.width ?? 0)),
    ).toBeGreaterThanOrEqual(24);
    await expect(bar.getByRole("separator")).toHaveCount(1);
    const sep = await bar.getByRole("separator").boundingBox();
    expect(sep?.x ?? 0).toBeGreaterThanOrEqual(
      (finish?.x ?? 0) + (finish?.width ?? 0),
    );
    expect((sep?.x ?? 0) + (sep?.width ?? 0)).toBeLessThanOrEqual(
      discard?.x ?? 0,
    );
    const last = await bar
      .locator(".control-bar__row")
      .evaluate((el) => el.lastElementChild?.textContent);
    expect(last).toContain("Discard…");
  });
}
