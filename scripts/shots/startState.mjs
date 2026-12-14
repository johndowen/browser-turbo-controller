export const RIDER = { email: "rider@example.com" };

// The page's start state for a scenario: what localStorage holds before the
// first page load, and the /api/* answers a signed-in Rider's browser gets.
export function startState(scenario) {
  const signedOut = scenario.signedOut === true;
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
            settings: { settings: [] },
            workouts: { workouts: [] },
            plans: { plans: [] },
            rides: { rides: [], deleted: [], cursor: null },
          },
        },
  };
}
