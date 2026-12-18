import { Library, memoryLibraryStore, memoryRideFileStore } from "@turbo/core";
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
