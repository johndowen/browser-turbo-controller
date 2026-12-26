import { describe, expect, it } from "vitest";
import { type FinishSent, GIVE_UP_MS, saveFinishedRide } from "./finishSave.js";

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

describe("2101 finish can list without sending", () => {
  it("2101-S1 list mode never sends, answers listed or list-failed; the wait is 15 seconds", async () => {
    const ok = steps(
      async () => "saved",
      async () => 1,
      never,
    );
    expect(await saveFinishedRide(ok.steps, "r1", "list")).toBe("listed");
    expect(ok.calls).toEqual(["list"]);
    const bad = steps(
      async () => "saved",
      async () => {
        throw new Error("x");
      },
      never,
    );
    expect(await saveFinishedRide(bad.steps, "r1", "list")).toBe("list-failed");
    expect(bad.calls).toEqual(["list"]);
    expect(GIVE_UP_MS).toBe(15_000);
  });
});
