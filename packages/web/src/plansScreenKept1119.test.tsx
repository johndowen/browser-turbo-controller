import "fake-indexeddb/auto";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PlanningCalendar } from "./PlanningCalendar.js";
import { startBlocker } from "./PreRide.js";

it("1119-S5 the device's Plans still show on the planning screen without an account", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "w1");
  await lib.planWorkout("2030-01-15", "Device Tempo", "-10m 75%");
  const html = renderToStaticMarkup(
    <PlanningCalendar
      initialOpen
      library={lib}
      onChange={() => undefined}
      today="2030-01-07"
    />,
  );
  expect(html).toContain("Device Tempo");
  expect(startBlocker(null, true)).toBeNull();
});
