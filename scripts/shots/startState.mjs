import { readFileSync } from "node:fs";

const fixture = JSON.parse(
  readFileSync(new URL("./fixture.json", import.meta.url), "utf8"),
);

export const RIDER = { email: "rider@example.com" };

function savedRows({ id, summary }) {
  const row = {
    id,
    startedAt: summary.startedAt,
    durationSeconds: summary.durationSeconds,
    load: summary.load,
    name: summary.name,
    summary,
  };
  return {
    calendar: row,
    stored: {
      ...row,
      source: "recorded",
      version: 1,
    },
  };
}

export function startState(scenario) {
  const signedOut = scenario.signedOut === true;
  const seed = scenario.seed !== false;
  const localStorage = { ...(scenario.localStorage ?? {}) };
  if (signedOut) localStorage["fake-auth"] = null;
  else if (!("fake-auth" in localStorage)) localStorage["fake-auth"] = RIDER;
  const saved = seed ? savedRows(fixture.savedRide) : null;
  const more = seed ? (scenario.rides ?? []).map(savedRows) : [];
  return {
    rides: seed && !signedOut ? fixture.rides : [],
    localStorage,
    api: signedOut
      ? null
      : {
          me: { userId: "fake-user" },
          fitness: { days: [] },
          calendar: {
            rides: saved
              ? [saved.calendar, ...more.map((m) => m.calendar)]
              : [],
            plans: scenario.plans ?? [],
          },
          records: {
            settings: {
              settings: [
                { key: "seasonPlanAsked", value: true, at: 1 },
                ...(seed
                  ? [
                      { key: "ftp", value: 200, at: 1 },
                      { key: "thresholdHeartRate", value: 170, at: 1 },
                    ]
                  : []),
              ],
            },
            workouts: { workouts: seed ? fixture.workouts : [] },
            plans: { plans: scenario.plans ?? [] },
            rides: {
              rides: saved ? [saved.stored, ...more.map((m) => m.stored)] : [],
              deleted: [],
              cursor: null,
              ids: [],
              missing: [],
            },
          },
        },
  };
}
