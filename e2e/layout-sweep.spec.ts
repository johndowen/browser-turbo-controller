import { expect, type Page, test } from "@playwright/test";
import { completeSetup, mainMenu, openBlankWorkout } from "./helpers";

// Layout faults a person would otherwise look for by eye, asserted on every
// screen at every width the suite covers. Add a screen here when you add one;
// a screen that is checked here never needs a human ticket for its widths.
async function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const root = document.documentElement;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}"`;
    const insideScroller = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const x = getComputedStyle(p).overflowX;
        if (x === "auto" || x === "scroll") return true;
      }
      return false;
    };

    if (root.scrollWidth > root.clientWidth) {
      faults.push(
        `the page scrolls sideways (${root.scrollWidth}px of ${root.clientWidth}px)`,
      );
    }
    const controls = document.querySelectorAll(
      "button, a[href], input, select, textarea, [role='button']",
    );
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width === 0 || box.height === 0) continue;
      if (style.visibility === "hidden" || insideScroller(el)) continue;
      if (box.left < -1 || box.right > root.clientWidth + 1) {
        faults.push(
          `${name(el)} reaches outside the screen (${Math.round(box.left)} to ${Math.round(box.right)} of ${root.clientWidth}px)`,
        );
      }
      const clips = style.overflowX === "hidden" || style.overflowX === "clip";
      if (
        clips &&
        style.textOverflow !== "ellipsis" &&
        el.scrollWidth > el.clientWidth + 1
      ) {
        faults.push(`${name(el)} cuts its text off`);
      }
    }
    return faults;
  });
}

const SCREENS = ["Workouts", "Calendar", "Fitness", "Devices", "Settings"];

test("every main screen fits the width, with every control inside it", async ({
  page,
}) => {
  await completeSetup(page);
  for (const screen of SCREENS) {
    const button = mainMenu(page).getByRole("button", {
      name: screen,
      exact: true,
    });
    await button.click();
    await expect(button).toHaveAttribute("aria-current", "page");
    expect(await layoutFaults(page), `${screen} screen`).toEqual([]);
  }
});

test("the Workout builder fits the width, with every control inside it", async ({
  page,
}) => {
  await completeSetup(page);
  await openBlankWorkout(page);
  expect(await layoutFaults(page), "Workout builder").toEqual([]);
});
