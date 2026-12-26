import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { RideHistory } from "./RideHistory.js";
import { useRideActions } from "./rideActions.js";
import {
  rideCommandsFrom,
  type WaitingRides,
  waitingRidesFrom,
} from "./waitingRides.js";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const isElement = (_x: object): _x is Element => true;

const summary = (id: string, outdoor: boolean): RideSummary => ({
  id,
  name: `Ride ${id}`,
  startedAt: 1000,
  durationSeconds: 60,
  load: null,
  plannedLoad: null,
  loadSource: "none",
  outdoor,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});
const start = (name: string, text: string) =>
  JSON.stringify({
    type: "ride-start",
    name,
    text,
    ftp: 200,
    steps: [{ watts: 100 }],
  });
const finish = JSON.stringify({ type: "finish", ts: 6000 });
const SWEET = [start("Sweet", "Warmup\n-2m 50%"), finish];
const DEVICE = [start("Device copy", "Warmup\n-1m 10%"), finish];

Reflect.set(globalThis, "window", globalThis);

Reflect.set(globalThis, "HTMLIFrameElement", class {});

function Probe(props: {
  waiting: WaitingRides;
  library: Library;
  fetchRide: (id: string) => Promise<string[] | null>;
  onRide: (p: { name: string; text: string }) => void;
  inAccount: boolean;
  expose: (a: ReturnType<typeof useRideActions>) => void;
}) {
  props.expose(
    useRideActions(
      props.waiting,
      props.library,
      () => undefined,
      props.fetchRide,
      {
        onRide: props.onRide,
        inAccount: () => props.inAccount,
      },
    ),
  );
  return null;
}

async function world(
  inAccount: boolean,
  fetchAnswers: (() => Promise<string[] | null>)[],
) {
  const store = memoryLibraryStore();
  await store.putWorkout({ id: "w1", name: "Sweet", text: "Warmup\n-10m 90%" });
  const library = await Library.open(store, () => "id");
  const files = memoryRideFileStore();
  const put = async (id: string, lines: string[]) => {
    const f = files.file(id);
    for (const l of lines) await f.append(l);
  };
  await put("R", DEVICE);
  await put("D", SWEET);
  const asked: string[] = [];
  const plans: { name: string; text: string }[] = [];
  const fetchRide = (id: string) => {
    asked.push(id);
    return (fetchAnswers.shift() ?? (async () => null))();
  };
  const ride = (id: string) => summary(id, false);
  let current: ReturnType<typeof useRideActions> | null = null;
  const probe = (
    <Probe
      waiting={waitingRidesFrom(files)}
      library={library}
      fetchRide={fetchRide}
      onRide={(p) => plans.push(p)}
      inAccount={inAccount}
      expose={(a) => {
        current = a;
      }}
    />
  );
  const doc: Record<string, unknown> = {
    nodeType: 9,
    addEventListener() {},
    activeElement: null,
  };
  const host: Record<string, unknown> = {
    nodeType: 1,
    ownerDocument: doc,
    namespaceURI: "http://www.w3.org/1999/xhtml",
    tagName: "DIV",
    nodeName: "DIV",
    childNodes: [],
    firstChild: null,
    addEventListener() {},
    removeEventListener() {},
  };
  doc.documentElement = host;
  if (!isElement(host)) throw new Error("unreachable");
  const root = createRoot(host);
  await act(async () => root.render(probe));
  const view = (id: string) => {
    if (!current) throw new Error("not rendered");
    const shown = current(ride(id), () => undefined);
    const a = shown.actions.find((x) => x.key === "rideToday");
    if (!a) throw new Error("no Ride today action");
    return { a, message: shown.message };
  };
  const run = async (id: string) => {
    await act(async () => {
      const a = view(id).a;
      if (a.kind === "button") a.run();
    });
  };
  return { library, asked, plans, view, run, root };
}

it("2064-S2 Ride today from an account Ride fetches it and leaves the Library alone", async () => {
  const w = await world(true, [async () => SWEET]);
  const before = w.library.workouts.map((x) => [x.name, x.text]);
  await w.run("R");
  expect(w.asked).toEqual(["R"]);
  expect(w.plans).toEqual([{ name: "Sweet", text: "Warmup\n-2m 50%" }]);
  expect(w.library.plans).toEqual([]);
  expect(w.library.workouts.map((x) => [x.name, x.text])).toEqual(before);
});

it("2064-S3 a failed fetch says so, keeps the action, and a second try rides", async () => {
  const w = await world(true, [
    async () => {
      throw new Error("offline");
    },
    async () => SWEET,
  ]);
  await w.run("R");
  expect(w.plans).toEqual([]);
  const v = w.view("R");
  expect(v.message).toEqual({
    text: "This Ride could not be fetched. Choose Ride today to try again.",
    failed: true,
  });
  expect(v.a.label).toBe("Ride today");
  expect(v.a.kind === "button" && v.a.disabled).toBeFalsy();
  await w.run("R");
  expect(w.plans).toEqual([{ name: "Sweet", text: "Warmup\n-2m 50%" }]);
  expect(w.view("R").message).toBeNull();
});

it("2064-S4 a Ride only on the device rides from its own Ride File", async () => {
  const w = await world(false, []);
  await w.run("D");
  expect(w.plans).toEqual([{ name: "Sweet", text: "Warmup\n-2m 50%" }]);
  expect(w.asked).toEqual([]);
});

it("2064-S5 Ride History offers Ride today once, for the indoor Ride", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const files = memoryRideFileStore();
  const html = renderToStaticMarkup(
    <RideHistory
      waiting={waitingRidesFrom(files)}
      commands={rideCommandsFrom(files)}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
      onRidePlan={() => undefined}
      accountRange={{
        rides: [summary("r1", false), summary("imp_1", true)],
        plans: [],
      }}
    />,
  );
  expect(html.split(">Ride today<").length - 1).toBe(1);
});
