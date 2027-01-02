import { readFileSync } from "node:fs";
import { Library, memoryLibraryStore } from "@turbo/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { fetchAccountPlans } from "./accountPlans.js";
import { fetchSavedWorkouts } from "./accountWorkouts.js";
import { CreatedWith } from "./CreatedWith.js";
import { fetchCalendarRange } from "./calendarRange.js";
import { PlannedWorkoutCard } from "./PlannedWorkoutCard.js";
import { WorkoutsScreen } from "./WorkoutsScreen.js";

const answering =
  (body: unknown): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body));
const noop = () => undefined;
const plan = (
  date: string,
  name: string,
  load: number | null,
  extra: Record<string, unknown> = {},
) => ({ date, name, text: "-1h 60%", load, ...extra });

it("2369-S2 the fetchers keep who made a plan or Workout", async () => {
  const plans = await fetchAccountPlans(
    answering({
      plans: [
        plan("2027-01-05", "Easy", 40, { createdWith: "Claude" }),
        plan("2027-01-06", "Mine", null, { createdWith: null }),
        plan("2027-01-07", "Old", null),
      ],
    }),
    "t",
  );
  expect(plans.map((p) => p.createdWith)).toEqual(["Claude", null, null]);
  const workouts = await fetchSavedWorkouts(
    answering({
      workouts: [
        { id: "w2", name: "Tempo", text: "-20m 85%", createdWith: "" },
        { id: "w1", name: "Mine", text: "-1h 60%" },
      ],
    }),
    "t",
  );
  expect(workouts.map((w) => w.createdWith)).toEqual(["", null]);
});

it("2369-S3 CreatedWith says the tool's name and the rule keeps it on one line", () => {
  expect(renderToStaticMarkup(<CreatedWith name="Claude" />)).toBe(
    '<span class="created-with" title="Created with Claude">Created with Claude</span>',
  );
  expect(renderToStaticMarkup(<CreatedWith name="" />)).toBe(
    '<span class="created-with" title="Created with AI">Created with AI</span>',
  );
  expect(renderToStaticMarkup(<CreatedWith name={null} />)).toBe("");
  expect(renderToStaticMarkup(<CreatedWith />)).toBe("");
  const css = readFileSync(
    new URL("./components.css", import.meta.url),
    "utf8",
  );
  const rule = /\.created-with\s*\{[^}]*\}/.exec(css)?.[0] ?? "";
  for (const d of [
    "overflow: hidden;",
    "text-overflow: ellipsis;",
    "white-space: nowrap;",
    "max-width: 100%;",
  ])
    expect(rule).toContain(d);
});

it("2369-S4 the planned card and the Workout card say who made them", async () => {
  const library = await Library.open(memoryLibraryStore(), () => "id");
  const badge =
    '<span class="created-with" title="Created with Claude">Created with Claude</span>';
  const card = (createdWith: string | null, featured: boolean) =>
    renderToStaticMarkup(
      <PlannedWorkoutCard
        library={library}
        plan={plan("2027-01-05", "Easy", 40, { createdWith })}
        date="2027-01-05"
        today="2027-01-04"
        onChange={noop}
        featured={featured}
      />,
    );
  for (const featured of [false, true]) {
    const html = card("Claude", featured);
    if (featured) {
      expect(html.split(badge).length - 1).toBe(1);
      expect(html).toContain(`Easy</b>${badge}`);
    } else expect(html).not.toContain("created-with");
    expect(card(null, featured)).not.toContain("created-with");
  }
  const html = renderToStaticMarkup(
    <WorkoutsScreen
      library={library}
      ftp={200}
      onChange={noop}
      onRide={noop}
      onOpenSettings={noop}
      accountWorkouts={[
        { id: "w2", name: "Tempo", text: "-20m 85%", createdWith: "Claude" },
        { id: "w1", name: "Mine", text: "-1h 60%", createdWith: null },
      ]}
    />,
  );
  const tempo = html.indexOf('wk-workout__name">Tempo<');
  const mine = html.indexOf('wk-workout__name">Mine<');
  expect(tempo).toBeGreaterThan(-1);
  expect(mine).toBeGreaterThan(tempo);
  expect(html.slice(tempo, mine)).toContain("Created with Claude");
  expect(html.slice(mine)).not.toContain("created-with");
});

it("2369-S5 the Calendar range keeps who made a plan", async () => {
  const range = await fetchCalendarRange(
    answering({
      weeks: [],
      rides: [],
      plans: [
        plan("2027-01-05", "Easy", 40, { createdWith: "Claude" }),
        plan("2027-01-06", "Mine", null),
      ],
    }),
    "t",
    "2027-01-01",
    "2027-01-31",
  );
  expect(range.plans.map((p) => p.createdWith)).toEqual(["Claude", null]);
});
