import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { dayLabel } from "./format.js";
import { PlanningCalendar } from "./PlanningCalendar.js";

const library = await Library.open(memoryLibraryStore(), () => "id");

it("1077-S1 Plan ahead lists its weeks latest first", () => {
  const html = renderToStaticMarkup(
    <PlanningCalendar
      library={library}
      onChange={() => undefined}
      today="2026-12-07"
      initialOpen
    />,
  );
  const at = ["2026-12-28", "2026-12-21", "2026-12-14"].map((d) =>
    html.indexOf(`>${dayLabel(d)}<`),
  );
  expect(at.every((i) => i >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(html).not.toContain(`>${dayLabel("2026-12-07")}<`);
  expect(html).not.toContain(`>${dayLabel("2027-01-04")}<`);
});
