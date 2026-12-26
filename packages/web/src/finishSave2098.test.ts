import { describe, expect, it } from "vitest";
import { type FinishSent, saveFinishedRide } from "./finishSave.js";

const never = new Promise<never>(() => {});
const steps = (
  sent: () => Promise<FinishSent>,
  loadList: () => Promise<unknown>,
  giveUp: Promise<unknown>,
) => {
  const calls: string[] = [];
  return {
    calls,
    steps: {
      sent: (id: string) => {
        calls.push(`sent:${id}`);
        return sent();
      },
      loadList: () => {
        calls.push("list");
        return loadList();
      },
      giveUp,
    },
  };
};

describe("2098 finish saves the Ride and loads the list", () => {
  it("2098-S1 the list is asked for only after the save answered saved", async () => {
    const s = steps(
      async () => "saved",
      async () => ({ rides: [] }),
      never,
    );
    expect(await saveFinishedRide(s.steps, "r1")).toBe("listed");
    expect(s.calls).toEqual(["sent:r1", "list"]);
  });

  it("2098-S2 anything but saved answers not-saved and never lists; a failing or stuck list answers list-failed", async () => {
    for (const answer of ["queued", "refused", "empty"] as const) {
      const s = steps(
        async () => answer,
        async () => ({}),
        never,
      );
      expect(await saveFinishedRide(s.steps, "r1")).toBe("not-saved");
      expect(s.calls).toEqual(["sent:r1"]);
    }
    const stuck = steps(
      () => never,
      async () => ({}),
      Promise.resolve(),
    );
    expect(await saveFinishedRide(stuck.steps, "r1")).toBe("not-saved");
    expect(stuck.calls).toEqual(["sent:r1"]);
    const rejects = steps(
      async () => "saved",
      () => Promise.reject(new Error("/api/calendar 503")),
      never,
    );
    expect(await saveFinishedRide(rejects.steps, "r1")).toBe("list-failed");
    const slow = steps(
      async () => "saved",
      () => never,
      Promise.resolve(),
    );
    expect(await saveFinishedRide(slow.steps, "r1")).toBe("list-failed");
  });
});
