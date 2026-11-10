import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const html = renderToStaticMarkup(
  <CalendarView
    rideFiles={memoryRideFileStore()}
    library={library}
    refreshKey={0}
    startingForm={null}
    onOpenSettings={() => undefined}
    onStartRide={() => undefined}
  />,
);

describe("Calendar screen", () => {
  it("has a Weeks / List toggle with Weeks showing first", () => {
    expect(html).toMatch(/aria-label="Calendar view"/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Weeks</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>List</);
  });
});
