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

it("932-S2 says failed with the reason when the server cannot be reached", async () => {
  const server = {
    pull: async () => {
      throw new Error("down");
    },
    push: async () => undefined,
  };
  const notes = createDataEngine<Note>(
    noteKind,
    memoryDeviceStore<Note>(),
    server,
  );
  await notes.sync().catch(() => undefined);
  expect(notes.status()).toEqual({ state: "failed", reason: "Error: down" });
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
