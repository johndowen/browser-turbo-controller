import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
  type RideSyncState,
} from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarView } from "./CalendarView.js";
import { RideHistory } from "./RideHistory.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");
const mine: RideSummary = {
  outdoor: false,
  loadSource: "power",
  id: "mine",
  name: "Local Spin",
  startedAt: new Date(2026, 11, 8, 18).getTime(),
  durationSeconds: 900,
  load: 20,
  plannedLoad: null,
  averagePower: 100,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
};

const count = (html: string, needle: string) => html.split(needle).length - 1;

function calendar(state: RideSyncState | null, account: boolean): string {
  return renderToStaticMarkup(
    <CalendarView
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      startingForm={null}
      onOpenSettings={() => undefined}
      onStartRide={() => undefined}
      narrow={false}
      today="2026-12-09"
      {...(account
        ? { accountRange: { rides: [mine], plans: [] } }
        : { initialRides: [mine] })}
      {...(state ? { syncStates: new Map([["mine", state]]) } : {})}
    />,
  );
}

it("1751-S1 a refused Ride shows one red dot with its words", () => {
  const html = calendar({ kind: "refused", reason: "Bad Ride." }, false);
  expect(count(html, 'data-sync-dot="red"')).toBe(1);
  expect(html).toContain('title="Refused: Bad Ride."');
  expect(html).toContain("Refused: Bad Ride.");
  expect(html).not.toContain('class="chip"');
});

it("1751-S2 a Ride listed from the account shows one green dot", () => {
  const html = calendar(null, true);
  expect(count(html, 'data-sync-dot="green"')).toBe(1);
  expect(html).toContain('title="saved to your account"');
  expect(html).toContain("saved to your account");
  expect(html).not.toContain('class="chip"');
});

it("1751-S3 a Ride not signed in shows one amber dot", () => {
  const html = calendar({ kind: "notSignedIn" }, false);
  expect(count(html, 'data-sync-dot="amber"')).toBe(1);
  expect(html).toContain("Not signed in on this device");
  expect(html).not.toContain("Waiting to upload");
});

it("1751-S4 a waiting Ride in Ride History shows one amber dot", () => {
  const html = renderToStaticMarkup(
    <RideHistory
      waiting={waitingRidesFrom(memoryRideFileStore())}
      commands={rideCommandsFrom(memoryRideFileStore())}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
      accountRange={{ rides: [], plans: [] }}
      heldRides={[mine]}
      syncStates={new Map([["mine", { kind: "waiting" }]])}
    />,
  );
  expect(count(html, 'data-sync-dot="amber"')).toBe(1);
  expect(html).toContain('title="Waiting to upload"');
  expect(html).toContain("Waiting to upload");
  expect(html).not.toContain('class="chip"');
});
