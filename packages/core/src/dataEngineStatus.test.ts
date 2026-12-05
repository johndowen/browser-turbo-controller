import { expect, it } from "vitest";

const engine = await import("./dataEngine.js").catch(() => undefined);

interface Note {
  id: string;
  text: string;
}
const noteKind = { name: "note", keyOf: (n: Note) => n.id };
const need = () => {
  if (!engine) throw new Error("dataEngine is missing");
  return engine;
};
const status = (n: unknown) =>
  (n as { status?: () => unknown }).status?.() as
    | { state: string; nextTryAt?: number; reason?: string }
    | undefined;

it("932-S1 says syncing during a sync and idle once it succeeds", async () => {
  const e = need();
  let during: unknown;
  let notes: ReturnType<typeof e.createDataEngine<Note>> | undefined;
  const server = {
    pull: async () => {
      during = status(notes);
      return [] as Note[];
    },
    push: async () => undefined,
  };
  notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
  );
  await notes.sync();
  expect(during).toMatchObject({ state: "syncing" });
  expect(status(notes)).toMatchObject({ state: "idle" });
});

it("932-S2 says waiting to retry with the next try time, then syncs by itself when the scheduler fires", async () => {
  const e = need();
  let time = 1000;
  const down = { value: true };
  let pulls = 0;
  const fired: { ms: number; run: () => void }[] = [];
  const server = {
    pull: async () => {
      pulls += 1;
      if (down.value) throw new Error("down");
      return [] as Note[];
    },
    push: async () => undefined,
  };
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
    {
      clock: () => time,
      scheduler: (ms: number, run: () => void) => {
        fired.push({ ms, run });
      },
    },
  );
  await notes.sync().catch(() => undefined);
  const s = status(notes);
  expect(s?.state).toBe("waiting");
  expect(s?.nextTryAt).toBe(1000 + (fired[0]?.ms ?? -1));
  down.value = false;
  time = s?.nextTryAt ?? 0;
  const before = pulls;
  fired[0]?.run();
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  expect(pulls).toBe(before + 1);
  expect(status(notes)).toMatchObject({ state: "idle" });
});

it("932-S3 says signed out and pushes nothing when the adapter says the Rider is signed out", async () => {
  const e = need();
  const pushed: unknown[] = [];
  const server = {
    signedIn: async () => false,
    pull: async () => [] as Note[],
    push: async (_k: string, r: readonly Note[]) => {
      pushed.push(r);
    },
  };
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
  );
  await notes.save({ id: "a", text: "hi" });
  await notes.sync().catch(() => undefined);
  expect(status(notes)).toMatchObject({ state: "signedOut" });
  expect(pushed).toEqual([]);
});

it("932-S4 says failed with the reason when the server refuses a note", async () => {
  const e = need();
  const server = {
    pull: async () => [] as Note[],
    push: async () => {
      throw new e.ServerRefusedError("text too long");
    },
  };
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
  );
  await notes.save({ id: "a", text: "hi" });
  await notes.sync().catch(() => undefined);
  expect(status(notes)).toMatchObject({
    state: "failed",
    reason: "text too long",
  });
});
