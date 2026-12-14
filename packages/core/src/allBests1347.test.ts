import { describe, expect, it } from "vitest";
import { allRideBests, newBests, type RideBests } from "./powerBests.js";

const ride = (
  id: string,
  startedAt: number,
  bests: (number | null)[],
): RideBests => ({
  id,
  startedAt,
  bests,
  outdoor: false,
});

describe("1347-S2 kept bests", () => {
  it("1347-S2 reads only Rides without kept bests and drops deleted Rides", async () => {
    const read: string[] = [];
    const kept = [
      ride("old", 1, [100, null, null, null]),
      ride("gone", 2, [999, null, null, null]),
    ];
    const r = await allRideBests({
      rides: [
        { id: "old", startedAt: 1, outdoor: false },
        { id: "new", startedAt: 3, outdoor: false },
      ],
      kept,
      read: async (id) => {
        read.push(id);
        return null;
      },
    });
    expect(read).toEqual(["new"]);
    expect(r.bests.map((b) => b.id)).toEqual(["old"]);
  });
});

describe("1347-S3 new bests", () => {
  it("1347-S3 lists beaten durations and not ties", () => {
    const before = [ride("a", 1, [null, null, 300, 280])];
    const next = ride("b", 2, [900, null, 312, 280]);
    expect(newBests(before, next)).toEqual([
      { label: "5 seconds", watts: 900 },
      { label: "5 minutes", watts: 312 },
    ]);
    expect(
      newBests([...before, next], ride("c", 3, [null, null, 10, null])),
    ).toEqual([]);
  });
});
