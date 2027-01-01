import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import {
  fetchAccountPlans,
  fetchPlanRest,
  removePlanRest,
} from "./accountPlans.js";
import { fetchCalendarRange } from "./calendarRange.js";
import { PlannedWorkoutCard } from "./PlannedWorkoutCard.js";
import { WHATS_NEW } from "./whatsNew.js";

const remove = await import("./RemovePlan.js").catch(() => undefined);
const PLAN_ERROR = "Could not remove the plan. Nothing was removed.";
const plans = [
  {
    date: "2027-01-05",
    name: "Easy",
    text: "-1h 60%",
    load: 40,
    createdWith: "Claude",
    planName: "Block",
  },
  {
    date: "2027-01-06",
    name: "Mine",
    text: "-1h 60%",
    load: null,
    createdWith: null,
    planName: null,
  },
  { date: "2027-01-07", name: "Old", text: "-1h 60%", load: null },
];
const answering =
  (body: unknown): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body));

type Call = [string, string, string | null];
const recording = (
  days: number,
  deleteStatus = 200,
): { fetcher: typeof fetch; calls: Call[] } => {
  const calls: Call[] = [];
  const fetcher: typeof fetch = async (url, init) => {
    const method = init?.method ?? "GET";
    calls.push([
      String(url),
      method,
      new Headers(init?.headers).get("Authorization"),
    ]);
    if (method === "GET")
      return new Response(
        JSON.stringify({ plan: { name: "Build to spring", days } }),
      );
    return new Response(JSON.stringify({ ok: true, removed: 27 }), {
      status: deleteStatus,
    });
  };
  return { fetcher, calls };
};

it("2378-S1 the fetchers keep which plan a day belongs to", async () => {
  const got = await fetchAccountPlans(answering({ plans }), "t");
  expect(got.map((p) => p.planName)).toEqual(["Block", null, null]);
  const range = await fetchCalendarRange(
    answering({ weeks: [], rides: [], plans }),
    "t",
    "2027-01-01",
    "2027-01-31",
  );
  expect(range.plans.map((p) => p.planName)).toEqual(["Block", null, null]);
});

it("2378-S2 the rest of a plan is read and removed with the account's token", async () => {
  const { fetcher, calls } = recording(27);
  expect(await fetchPlanRest(fetcher, "t1", "2027-01-06")).toEqual({
    name: "Build to spring",
    days: 27,
  });
  expect(await removePlanRest(fetcher, "t1", "2027-01-06")).toBe(27);
  const url = "/api/records-plans?plan=2027-01-06";
  expect(calls).toEqual([
    [url, "GET", "Bearer t1"],
    [url, "DELETE", "Bearer t1"],
  ]);
  const down: typeof fetch = async () => new Response("{}", { status: 503 });
  const throws: typeof fetch = async () => {
    throw new Error("offline");
  };
  for (const f of [down, throws]) {
    for (const run of [fetchPlanRest, removePlanRest]) {
      const error = await run(f, "t1", "2027-01-06").catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      expect(error instanceof Error && error.message).toBe(PLAN_ERROR);
    }
  }
});

it("2378-S3 removeRestOfPlan asks first and then removes the rest", async () => {
  const run = async (
    days: number,
    answer: boolean,
    status = 200,
    token: string | null = "t1",
  ) => {
    const { fetcher, calls } = recording(days, status);
    const asked: unknown[][] = [];
    const result = await remove?.removeRestOfPlan("2027-01-06", {
      token: async () => token,
      fetcher,
      ask: async (...args: unknown[]) => {
        asked.push(args);
        return answer;
      },
    });
    return { result, asked, calls };
  };
  const labels = { confirm: "Remove plan", cancel: "Keep plan" };
  const question = (n: string) =>
    `Remove the rest of "Build to spring"? ${n} will be removed. Days you've ridden, edited or moved stay.`;
  const yes = await run(27, true);
  expect(yes.asked).toEqual([[question("27 days"), labels]]);
  expect(yes.result).toEqual({
    ok: true,
    message: 'Removed the rest of "Build to spring"',
  });
  expect((await run(1, true)).asked[0]?.[0]).toBe(question("1 day"));
  const no = await run(27, false);
  expect(no.result).toEqual({ ok: false, cancelled: true });
  expect(no.calls.map((c) => c[1])).toEqual(["GET"]);
  const failure = { ok: false, cancelled: false, message: PLAN_ERROR };
  expect((await run(27, true, 503)).result).toEqual(failure);
  const none = await run(27, true, 200, null);
  expect(none.result).toEqual(failure);
  expect(none.calls).toEqual([]);
});

it("2378-S4 only a day of a plan offers Remove plan, and What's new says so", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const card = (planName: string | null, featured: boolean) =>
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <PlannedWorkoutCard
          library={library}
          plan={{
            date: "2027-01-05",
            name: "Easy",
            text: "-1h 60%",
            load: 40,
            createdWith: "Claude",
            planName,
          }}
          date="2027-01-05"
          today="2027-01-04"
          onChange={() => undefined}
          featured={featured}
        />
      </QueryClientProvider>,
    );
  for (const featured of [false, true]) {
    const html = card("Block", featured);
    expect(html.split(">Remove rest of plan</button>").length - 1).toBe(
      featured ? 1 : 0,
    );
    expect(html.split(">Remove</button>").length - 1).toBe(featured ? 1 : 0);
    expect(card(null, featured)).not.toContain("Remove rest of plan");
  }
  expect(WHATS_NEW[6]).toEqual({
    id: "ai-tools-remove-plan",
    date: "2026-12-31",
    kind: "feature",
    title: "Remove a whole plan in one go",
    text: "A day your AI tool planned has Remove plan, which takes the rest of that plan off your Calendar in one go.",
  });
});

it("2378-S5 both Calendar screens know the failure and retry it", () => {
  const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
  const calendar = read("./CalendarView.tsx");
  const planning = read("./PlanningCalendar.tsx");
  expect(calendar).toContain("PLAN_NOT_REMOVED");
  expect(planning).not.toContain("PLAN_NOT_REMOVED");
  expect(planning).toContain("PLAN_NOT_SAVED");
  expect(planning.split(">Try again</Button>").length - 1).toBe(1);
});

it("2413-S1 a planned card shows only Ride, and featured or menu keep the rest in a ⋯ menu", () => {
  const library = Library.open(memoryLibraryStore(), () => "id");
  return library.then((lib) => {
    const card = (
      extra: { featured?: boolean; menu?: boolean },
      today = "2027-01-05",
    ) =>
      renderToStaticMarkup(
        <QueryClientProvider client={new QueryClient()}>
          <PlannedWorkoutCard
            library={lib}
            plan={{
              date: "2027-01-05",
              name: "Easy",
              text: "-1h 60%",
              load: 40,
              createdWith: "Claude",
              planName: "Block",
            }}
            date="2027-01-05"
            today={today}
            onRide={() => undefined}
            onChange={() => undefined}
            {...extra}
          />
        </QueryClientProvider>,
      );
    const plain = card({});
    expect(plain.split("<button").length - 1).toBe(1);
    expect(plain).toContain(
      '<button aria-label="Ride Easy" type="button" class="btn">Ride</button>',
    );
    expect(plain).not.toContain("Created with Claude");
    expect(plain).toContain("1h00m · Load 40");
    for (const bad of ["Move to", ">Remove", "<details", 'type="date"'])
      expect(plain).not.toContain(bad);
    for (const extra of [{ featured: true }, { menu: true }]) {
      const out = card(extra);
      expect(out.split("<details").length - 1).toBe(1);
      const at = [
        'aria-label="Ride Easy"',
        '<summary aria-label="Move or remove Easy">⋯</summary>',
        ">Move to another day</button>",
        ">Remove</button>",
        ">Remove rest of plan</button>",
      ].map((s) => out.indexOf(s));
      expect(at.every((n) => n >= 0)).toBe(true);
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(out).not.toContain('type="date"');
      expect(out).not.toContain("today-workout__more");
    }
    const featured = card({ featured: true });
    expect(featured).toContain('aria-label="Workout graph"');
    expect(featured).toContain(
      'class="btn btn--primary today-workout__ride">Ride</button>',
    );
  });
});

it("2419-S1 only the plan of today has a Ride button", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  const card = (extra: { menu?: boolean }, today: string) =>
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <PlannedWorkoutCard
          library={lib}
          plan={{
            date: "2027-01-05",
            name: "Easy",
            text: "-1h 60%",
            load: 40,
            createdWith: "Claude",
            planName: "Block",
          }}
          date="2027-01-05"
          today={today}
          onRide={() => undefined}
          onChange={() => undefined}
          {...extra}
        />
      </QueryClientProvider>,
    );
  expect(card({}, "2027-01-04")).toBe(
    '<div class="card card--compact"><span class="plan-zone-bar"></span><b>Easy</b><span>1h00m · Load 40 · Endurance</span></div>',
  );
  const menu = card({ menu: true }, "2027-01-04");
  expect(menu).not.toContain('aria-label="Ride Easy"');
  expect(menu.split("<details").length - 1).toBe(1);
  const at = [
    '<summary aria-label="Move or remove Easy">⋯</summary>',
    ">Move to another day</button>",
    ">Remove</button>",
    ">Remove rest of plan</button>",
  ].map((x) => menu.indexOf(x));
  expect(at.every((n) => n >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
  const same = card({}, "2027-01-05");
  expect(same.split("<button").length - 1).toBe(1);
  expect(same).toContain(
    '<button aria-label="Ride Easy" type="button" class="btn">Ride</button>',
  );
});

it("2413-S3 What's new starts with the shorter planned days item", () => {
  expect(WHATS_NEW[3]).toEqual({
    id: "calendar-short-planned-days",
    date: "2027-01-01",
    kind: "feature",
    title: "Shorter planned days",
    text: "A planned day now shows only its Ride button; move it to another day or remove it from the day's ⋯ menu.",
  });
});

it("2429-S3 a coming card has a zone bar and names its zone; today's large card is unchanged", async () => {
  const lib = await Library.open(memoryLibraryStore(), () => "id");
  const card = (today: string, featured: boolean) =>
    renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <PlannedWorkoutCard
          library={lib}
          plan={{
            date: "2027-01-05",
            name: "Easy",
            text: "-1h 60%",
            load: 40,
            createdWith: "Claude",
            planName: "Block",
          }}
          date="2027-01-05"
          today={today}
          onRide={() => undefined}
          onChange={() => undefined}
          featured={featured}
        />
      </QueryClientProvider>,
    );
  expect(card("2027-01-04", false)).toBe(
    '<div class="card card--compact"><span class="plan-zone-bar"></span><b>Easy</b><span>1h00m · Load 40 · Endurance</span></div>',
  );
  const big = card("2027-01-05", true);
  expect(big).toContain(
    '<span class="created-with" title="Created with Claude">Created with Claude</span>',
  );
  expect(big).toContain('aria-label="Ride Easy"');
});

it("2429-S4 What's new starts with the zone days item", () => {
  expect(WHATS_NEW[0]).toEqual({
    id: "calendar-zone-days",
    date: "2027-01-01",
    kind: "feature",
    title: "Planned days read at a glance",
    text: "Each coming planned day has a bar in its zone colour and names its zone, and on a phone it is one row with its date beside it.",
  });
});
