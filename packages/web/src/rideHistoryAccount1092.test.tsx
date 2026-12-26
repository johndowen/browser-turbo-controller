import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Library,
  memoryLibraryStore,
  memoryRideFileStore,
  type RideSummary,
} from "@turbo/core";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DurabilityCard } from "./DurabilityCard.js";
import { RideDriftPanel } from "./RideDrift.js";
import { RideHistory } from "./RideHistory.js";
import type { AccountRideAnswer } from "./ridesSync.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";

const library = await Library.open(memoryLibraryStore(), () => "id");

const summary = (n: number): RideSummary => ({
  id: `r${n}`,
  name: `Ride number ${n}`,
  startedAt: new Date(2026, 10, n, 18).getTime(),
  durationSeconds: 1800 + n,
  load: 10 + n,
  plannedLoad: null,
  loadSource: "power",
  outdoor: false,
  averagePower: null,
  averageHeartRate: null,
  distanceMeters: null,
  powerGraph: [],
});

it("1092-S1 Ride History lists all 12 account Rides newest first and downloads no Ride File", () => {
  const rides = Array.from({ length: 12 }, (_, i) => summary(i + 1));
  const files = memoryRideFileStore();
  let reads = 0;
  const counting = {
    ...files,
    read: async (id: string) => {
      reads++;
      return files.read(id);
    },
  };
  const html = renderToStaticMarkup(
    <RideHistory
      waiting={waitingRidesFrom(counting)}
      commands={rideCommandsFrom(counting)}
      library={library}
      refreshKey={0}
      onStartRide={() => undefined}
      accountRange={{ rides, plans: [] }}
    />,
  );
  const at = (n: number) => html.indexOf(`Ride number ${n}<`);
  for (let n = 1; n <= 12; n++) expect(at(n)).toBeGreaterThan(-1);
  for (let n = 1; n < 12; n++) expect(at(n + 1)).toBeLessThan(at(n));
  expect(html).toContain(">22<");
  expect(reads).toBe(0);
});

const { DriftTrendChart, RideDriftTrend } = await import(
  "./DriftTrend.js"
).catch(() => ({ DriftTrendChart: undefined, RideDriftTrend: undefined }));

const day = (n: number) => new Date(2026, 10, n, 18).getTime();
const label = (n: number, f: string) =>
  `aria-label="Ride of ${new Date(day(n)).toLocaleDateString()}: ${f}% drift"`;
const entry = (id: string, n: number, decoupling: number | null) => ({
  id,
  startedAt: day(n),
  decoupling,
  threshold: null,
});
const trendAnswer = [
  entry("r4", 4, 4.1),
  entry("r1", 1, 8),
  entry("r2", 2, 7.2),
  {
    ...entry("r7", 7, null),
    threshold: { reps: 2, minutes: 4, watts: 250, rise: 6 },
  },
  entry("r3", 3, 6.4),
  entry("r5", 5, 3.6),
  entry("r6", 6, 3),
];
const chart = (rides: typeof trendAnswer) =>
  DriftTrendChart
    ? renderToStaticMarkup(DriftTrendChart({ rides, onOpen: () => undefined }))
    : "";
const count = (html: string, part: string) => html.split(part).length - 1;

it("2084-S1 the chart shows each Ride's drift oldest first with its direction in words", () => {
  const html = chart(trendAnswer);
  expect(html).toContain('aria-label="Heart-rate drift over time"');
  expect(html).toContain("<h3>Heart-rate drift over time</h3>");
  expect(html).toContain(
    "Going down: a median of 7.2% over your earliest 3 Rides, and 3.6% over your latest 3. Lower drift means heart rate holds steadier against power.",
  );
  expect(count(html, "<button")).toBe(6);
  const at = [
    label(1, "8.0"),
    label(2, "7.2"),
    label(3, "6.4"),
    label(4, "4.1"),
    label(5, "3.6"),
    label(6, "3.0"),
  ].map((l) => html.indexOf(l));
  expect(at[0]).toBeGreaterThan(-1);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
});

it("2084-S2 the chart says going up and holding steady", () => {
  const flipped = trendAnswer.map((e) =>
    e.decoupling === null ? e : { ...e, decoupling: 11 - e.decoupling },
  );
  expect(chart(flipped)).toContain(
    "Going up: a median of 3.8% over your earliest 3 Rides, and 7.4% over your latest 3. Heart rate is rising more against power than it did.",
  );
  const steady = [5, 5.4, 4.6, 5.2, 5.4].map((d, i) =>
    entry(`s${i}`, i + 1, d),
  );
  expect(chart(steady)).toContain(
    "Holding steady: a median of 5.2% over your earliest 2 Rides, and 5.3% over your latest 2.",
  );
});

it("2084-S3 too few Rides says so, and no figure says none yet", () => {
  const four = chart(trendAnswer.slice(0, 4));
  expect(four).toContain(
    "Too few Rides to show a direction: 3 Rides have a drift figure, and a direction needs 4.",
  );
  expect(count(four, "<button")).toBe(3);
  expect(chart(trendAnswer.slice(1, 2))).toContain(
    "Too few Rides to show a direction: 1 Ride has a drift figure, and a direction needs 4.",
  );
  const none = chart([
    entry("n", 1, null),
    trendAnswer[3] ?? entry("x", 7, null),
  ]);
  expect(none).toContain(
    "No Ride has a drift figure yet. Steady riding in Z2–Z3 for 20\u00a0minutes or more gives one.",
  );
  expect(none).not.toContain("<button");
  expect(none).not.toContain("<ol");
});

const buttons = (
  node: ReactNode,
): ReactElement<{ children?: ReactNode; [k: string]: unknown }>[] => {
  if (Array.isArray(node)) return node.flatMap(buttons);
  if (!isValidElement<{ children?: ReactNode; [k: string]: unknown }>(node))
    return [];
  const own = node.type === "button" ? [node] : [];
  return [...own, ...buttons(node.props.children)];
};

it("2084-S4 choosing a point opens that Ride and the List shows the chart above the table", () => {
  const opened: string[] = [];
  const found = DriftTrendChart
    ? buttons(
        DriftTrendChart({
          rides: trendAnswer,
          onOpen: (id) => opened.push(id),
        }),
      )
    : [];
  expect(found.length).toBe(6);
  const onClick = found[1]?.props.onClick;
  if (typeof onClick === "function") onClick();
  expect(opened).toEqual(["r2"]);
  expect(`aria-label="${found[1]?.props["aria-label"]}"`).toBe(label(2, "7.2"));

  const client = new QueryClient();
  client.setQueryData(["rideDrift"], trendAnswer);
  const missing: AccountRideAnswer = { kind: "missing" };
  const files = memoryRideFileStore();
  const list = (withLoad: boolean) =>
    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <RideHistory
          waiting={waitingRidesFrom(files)}
          commands={rideCommandsFrom(files)}
          library={library}
          refreshKey={0}
          onStartRide={() => undefined}
          accountRange={{ rides: [summary(1), summary(2)], plans: [] }}
          {...(withLoad ? { loadRide: async () => missing } : {})}
        />
      </QueryClientProvider>,
    );
  const html = list(true);
  const chartAt = html.indexOf('aria-label="Heart-rate drift over time"');
  expect(chartAt).toBeGreaterThan(-1);
  expect(chartAt).toBeLessThan(html.indexOf("<table"));
  expect(list(false)).not.toContain("Heart-rate drift over time");
});

it("2084-S5 the chart, the Ride page and Fitness write the same figure", () => {
  const answer = [entry("r2", 2, 7.46)];
  const client = new QueryClient();
  client.setQueryData(["rideDrift"], answer);
  const inClient = (node: ReactElement) =>
    renderToStaticMarkup(
      <QueryClientProvider client={client}>{node}</QueryClientProvider>,
    );
  const trend = RideDriftTrend
    ? inClient(<RideDriftTrend onOpen={() => undefined} />)
    : "";
  expect(trend).toContain(label(2, "7.5"));
  expect(inClient(<RideDriftPanel rideId="r2" />)).toContain(
    "<strong>7.5%</strong>",
  );
  expect(
    renderToStaticMarkup(<DurabilityCard rides={answer} now={day(3)} />),
  ).toContain("Latest Ride: 7.5%.");
});
