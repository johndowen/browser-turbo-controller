import { readFileSync } from "node:fs";

const fixtureWorkouts = JSON.parse(
  readFileSync(new URL("./fixture.json", import.meta.url), "utf8"),
).workouts;

export const RIDER = { email: "rider@example.com" };

export function startState(scenario) {
  const signedOut = scenario.signedOut === true;
  const seed = scenario.seed !== false;
  const localStorage = { ...(scenario.localStorage ?? {}) };
  if (signedOut) localStorage["fake-auth"] = null;
  else if (!("fake-auth" in localStorage)) localStorage["fake-auth"] = RIDER;
  return {
    localStorage,
    api: signedOut
      ? null
      : {
          me: { userId: "fake-user" },
          fitness: { days: [] },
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
            workouts: { workouts: seed ? fixtureWorkouts : [] },
            plans: { plans: [] },
            rides: {
              rides: [],
              deleted: [],
              cursor: null,
              ids: [],
              missing: [],
            },
          },
        },
  };
}
