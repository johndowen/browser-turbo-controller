import { readFileSync } from "node:fs";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

const css = readFileSync(new URL("./workouts.css", import.meta.url), "utf8");
const block = (selector: string) =>
  css.match(
    new RegExp(`${selector.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`),
  )?.[1] ?? "";
const library = await Library.open(memoryLibraryStore(), () => "w1");
const noop = () => undefined;
const render = (zone: string | null = null, band: string | null = null) => {
  return renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      initialZone={zone}
      initialBand={band}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
    />,
  );
};

it("1008-S1 search and all filters sit in two rows, with no chip rows", () => {
  const html = render();
  expect(html.match(/class="wk-controls"/g)).toHaveLength(1);
  expect(html.match(/class="wk-filters"/g)).toHaveLength(1);
  expect(html).not.toContain("filter-bar");
  expect(html.match(/<select/g)).toHaveLength(3);
  expect(block(".wk-controls")).toMatch(/flex-wrap:\s*nowrap/);
  expect(block(".wk-filters")).not.toMatch(/flex-wrap:\s*wrap/);
});

it("1008-S2 a picked Type shows a removable Threshold tag", () => {
  expect(render()).not.toContain('aria-label="Remove Threshold"');
  const html = render("Z4");
  expect(html).toContain('aria-label="Remove Threshold"');
  expect(html).toMatch(/<option value="Z4" selected[^>]*>Threshold</);
});

it("1008-S2 Duration picks show a removable tag", () => {
  const html = render(null, "under-30");
  expect(html).toContain('aria-label="Remove ');
  expect(html).toMatch(/<option value="under-30" selected/);
});

it("1008-S3 All, Starter and Mine are one segmented control", () => {
  const html = render();
  const group =
    html.match(
      /<div role="group" aria-label="Source" class="wk-segmented">(.*?)<\/div>/,
    )?.[1] ?? "";
  expect(group.match(/<button/g)).toHaveLength(3);
  expect(group).toMatch(/aria-pressed="true"[^>]*>All</);
  expect(group).toContain(">Starter<");
  expect(group).toContain(">Mine<");
});
