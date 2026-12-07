import { expect, type Page, test } from "@playwright/test";
import { completeSetup, openSimulatedRide, saveWorkout } from "./helpers";

const NAMES = [
  "Move controls",
  /^(Pause|Resume)$/,
  "−1%",
  "+1%",
  "Skip step",
  "Lap",
  "Finish",
  "Discard…",
];

async function openRide(page: Page) {
  await completeSetup(page);
  await saveWorkout(page, "Controls row", "-10m 60%\n-10m 90%");
  await openSimulatedRide(page);
}

async function rects(page: Page) {
  const bar = page.getByRole("region", { name: "Ride controls", exact: true });
  const row = bar.locator(".control-bar__row");
  const rowBox = await row.boundingBox();
  const boxes = [];
  for (const name of NAMES) {
    const b = await bar
      .getByRole("button", { name, exact: typeof name === "string" })
      .boundingBox();
    boxes.push(b);
  }
  const intensity = await bar
    .getByRole("region", { name: "Intensity" })
    .boundingBox();
  return { rowBox, boxes, intensity };
}

test("1022-S1 the Ride controls sit in one row no taller than 64px at 390x844", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRide(page);
  const { rowBox, boxes, intensity } = await rects(page);
  expect(rowBox?.height ?? 999).toBeLessThanOrEqual(64);
  const all = [...boxes, intensity];
  for (const b of all) {
    expect(b).not.toBeNull();
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(40);
    expect(b?.width ?? 0).toBeGreaterThanOrEqual(40 - 1);
    expect(b?.y ?? 0).toBeGreaterThanOrEqual((rowBox?.y ?? 0) - 1);
    expect((b?.y ?? 0) + (b?.height ?? 0)).toBeLessThanOrEqual(
      (rowBox?.y ?? 0) + (rowBox?.height ?? 0) + 1,
    );
  }
});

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
