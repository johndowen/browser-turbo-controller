import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type SettingValues,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { FitnessView } from "./FitnessView.js";
import { waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const render = (rideFiles: ReturnType<typeof memoryRideFileStore>) =>
  renderToStaticMarkup(
    <FitnessView
      library={library}
      waiting={waitingRidesFrom(rideFiles)}
      refreshKey={0}
      startingForm={null}
      onStartRide={() => undefined}
    />,
  );

it("1299-S12 rendering Fitness leaves the stored Ride File lines unchanged", async () => {
  const store = memoryRideFileStore();

  await store.file("a").append(JSON.stringify({ type: "note", ts: 1 }));
  const before = JSON.stringify(await store.read("a"));
  render(store);
  expect(JSON.stringify(await store.read("a"))).toBe(before);
  expect(await store.ids()).toEqual(["a"]);
});

it("1299-S14 a signed-out Rider's Ride is saved and shown with no network request", async () => {
  const fetcher = vi.fn(() => Promise.reject(new Error("offline")));
  vi.stubGlobal("fetch", fetcher);
  const store = memoryRideFileStore();
  await store.file("a").append(JSON.stringify({ type: "note", ts: 1 }));
  render(store);
  expect(await store.ids()).toEqual(["a"]);
  expect(fetcher).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

it("1566-S2 the Fitness tab shows today's phase under the header", () => {
  const html = (accountSettings: SettingValues) =>
    renderToStaticMarkup(
      <FitnessView
        library={library}
        waiting={waitingRidesFrom(memoryRideFileStore())}
        refreshKey={0}
        startingForm={null}
        onStartRide={() => undefined}
        accountSettings={accountSettings}
      />,
    );
  const on = html({
    seasonPlan: {
      holdFitness: null,
      goals: [
        {
          kind: "raceSeason",
          name: "Always racing",
          start: "2000-01-01",
          end: "2999-12-31",
        },
      ],
    },
  });
  const line = '<p class="season-phase">Race season: Always racing</p>';
  expect(on).toContain(line);
  expect(on.indexOf(line)).toBeGreaterThan(on.indexOf("</h2>"));
  expect(html({})).not.toContain("season-phase");
});
