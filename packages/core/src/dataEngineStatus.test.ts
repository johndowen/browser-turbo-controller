import { expect, it } from "vitest";
import {
  createDataEngine,
  memoryDeviceStore,
  ServerRefusedError,
} from "./dataEngine.js";

interface Note {
  id: string;
  text: string;
}
const noteKind = { name: "note", keyOf: (n: Note) => n.id };
const none: readonly Note[] = [];

it("932-S1 says syncing during a sync and idle once it succeeds", async () => {
  let during: unknown;
  let notes: ReturnType<typeof createDataEngine<Note>> | undefined;
  const server = {
    pull: async () => {
      during = notes?.status();
      return none;
    },
    push: async () => undefined,
  };
  notes = createDataEngine<Note>(noteKind, memoryDeviceStore<Note>(), server);
  await notes.sync();
  expect(during).toMatchObject({ state: "syncing" });
  expect(notes.status()).toMatchObject({ state: "idle" });
});

it("932-S2 says waiting to retry with the next try time, then syncs by itself when the scheduler fires", async () => {
  let time = 1000;
  const down = { value: true };
  let pulls = 0;
  const fired: { ms: number; run: () => void }[] = [];
  const server = {
    pull: async () => {
      pulls += 1;
      if (down.value) throw new Error("down");
      return none;
    },
    push: async () => undefined,
  };
  const notes = createDataEngine<Note>(
    noteKind,
    memoryDeviceStore<Note>(),
    server,
    {
      clock: () => time,
      scheduler: (ms: number, run: () => void) => {
        fired.push({ ms, run });
      },
    },
  );
  await notes.sync().catch(() => undefined);
  const s = notes.status();
  expect(s).toEqual({
    state: "waiting",
    nextTryAt: 1000 + (fired[0]?.ms ?? -1),
  });
  down.value = false;
  time = s.state === "waiting" ? s.nextTryAt : 0;
  const before = pulls;
  fired[0]?.run();
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  expect(pulls).toBe(before + 1);
  expect(notes.status()).toMatchObject({ state: "idle" });
});

it("932-S3 says signed out and pushes nothing when the adapter says the Rider is signed out", async () => {
  const pushed: unknown[] = [];
  const server = {
    signedIn: async () => false,
    pull: async () => none,
    push: async (_k: string, r: readonly Note[]) => {
      pushed.push(r);
    },
  };
  const notes = createDataEngine<Note>(
    noteKind,
    memoryDeviceStore<Note>(),
    server,
  );
  await notes.save({ id: "a", text: "hi" });
  await notes.sync().catch(() => undefined);
  expect(notes.status()).toMatchObject({ state: "signedOut" });
  expect(pushed).toEqual([]);
});

it("932-S4 says failed with the reason when the server refuses a note", async () => {
  const server = {
    pull: async () => none,
    push: async () => {
      throw new ServerRefusedError("text too long");
    },
  };
  const notes = createDataEngine<Note>(
    noteKind,
    memoryDeviceStore<Note>(),
    server,
  );
  await notes.save({ id: "a", text: "hi" });
  await notes.sync().catch(() => undefined);
  expect(notes.status()).toMatchObject({
    state: "failed",
    reason: "text too long",
  });
});
