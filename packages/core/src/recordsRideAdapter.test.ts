import { describe, expect, it } from "vitest";
import {
  type RecordsRideClient,
  recordsRideAdapter,
} from "./recordsRideAdapter.js";

const info = {
  id: "r1",
  startedAt: 1,
  durationSeconds: 60,
  load: null,
  source: "recorded",
  name: "Morning",
};
const fakeClient = () => {
  const versions = new Map<string, number>([["r1", 1]]);
  const downloads: string[] = [];
  const removed: string[] = [];
  const client: RecordsRideClient = {
    list: async () =>
      [...versions].map(([id, version]) => ({ ...info, id, version })),
    download: async (id) => {
      downloads.push(id);
      return id === "gone" ? null : ['{"t":1}'];
    },
    upload: async (r) => {
      if (r.id === "bad") return null;
      const next = (versions.get(r.id) ?? 0) + 1;
      versions.set(r.id, next);
      return next;
    },
    remove: async (id) => {
      removed.push(id);
      versions.delete(id);
    },
  };
  return { client, versions, downloads, removed };
};

describe("recordsRideAdapter", () => {
  it("removes a deleted Ride from the account", async () => {
    const { client, removed } = fakeClient();
    const adapter = recordsRideAdapter(client);
    await adapter.pull("rides");
    await adapter.delete?.("rides", "r1");
    expect(removed).toEqual(["r1"]);
    expect(await adapter.pull("rides")).toEqual([]);
  });

  it("982 pullChanges falls back to the full list when the client has no changes call", async () => {
    const { client } = fakeClient();
    const adapter = recordsRideAdapter(client);
    const got = await adapter.pullChanges?.("rides");
    expect(got?.full).toBe(true);
    expect(got?.records.map((r) => r.id)).toEqual(["r1"]);
    expect(got?.deleted).toEqual([]);
  });

  it("982 pullChanges asks from the kept position and keeps the new one after commit", async () => {
    const { client } = fakeClient();
    const asked: (number | null)[] = [];
    const saved: number[] = [];
    const withChanges: RecordsRideClient = {
      ...client,
      changes: async (since) => {
        asked.push(since);
        return {
          rides: [],
          deleted: ["x"],
          cursor: since === null ? 5 : 9,
          full: since === null,
        };
      },
    };
    const adapter = recordsRideAdapter(withChanges, {
      load: async () => null,
      save: async (n) => void saved.push(n),
    });
    const first = await adapter.pullChanges?.("rides");
    await first?.commit?.();
    const second = await adapter.pullChanges?.("rides");
    await second?.commit?.();
    expect(asked).toEqual([null, 5]);
    expect(saved).toEqual([5, 9]);
    expect(second?.deleted).toEqual(["x"]);
  });
});
