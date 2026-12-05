import { expect, it } from "vitest";
import { backoffMs } from "./settingsSync.js";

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

const fakeServer = (initial: Note[], down: { value: boolean }) => {
  let held = [...initial];
  const deleted: string[] = [];
  return {
    held: () => held,
    deleted,
    pull: async () => {
      if (down.value) throw new Error("down");
      return held;
    },
    push: async (_k: string, r: readonly Note[]) => {
      if (down.value) throw new Error("down");
      held = [...r];
    },
    delete: async (_k: string, id: string) => {
      if (down.value) throw new Error("down");
      deleted.push(id);
      held = held.filter((n) => n.id !== id);
    },
  };
};
const setup = async (down: { value: boolean }) => {
  const e = need();
  const server = fakeServer([], down);
  const store = e.memoryDeviceStore<Note>();
  const waits: number[] = [];
  const notes = e.createDataEngine<Note>(noteKind, store, server, {
    clock: () => 1000,
    scheduler: (ms: number) => {
      waits.push(ms);
    },
  });
  await notes.save({ id: "a", text: "hi" });
  await notes.sync();
  return { notes, server, store, waits };
};

it("931-S1 removes an unreachable-server delete from the list and queues it in the outbox", async () => {
  const down = { value: false };
  const { notes, store } = await setup(down);
  down.value = true;
  await notes.delete("a");
  expect(await notes.list()).toEqual([]);
  const outbox = await (store as { load(k: string): Promise<unknown> }).load(
    "note.outbox",
  );
  expect(outbox).toHaveLength(1);
});

it("931-S2 sends the waiting delete on sync, empties the outbox and keeps the note gone", async () => {
  const down = { value: false };
  const { notes, server, store } = await setup(down);
  down.value = true;
  await notes.delete("a");
  down.value = false;
  await notes.sync();
  expect(server.deleted).toEqual(["a"]);
  expect(
    await (store as { load(k: string): Promise<unknown> }).load("note.outbox"),
  ).toEqual([]);
  expect(await notes.list()).toEqual([]);
});

it("931-S3 waits backoffMs of the failure count before the next try", async () => {
  const down = { value: false };
  const { notes, waits } = await setup(down);
  down.value = true;
  await notes.delete("a");
  await notes.sync().catch(() => undefined);
  expect(waits).toEqual([backoffMs(1), backoffMs(2)]);
});

it("931-S2 retries the waiting delete when the scheduler runs the retry", async () => {
  const e = need();
  const down = { value: true };
  const server = fakeServer([], down);
  const runs: (() => void)[] = [];
  const store = e.memoryDeviceStore<Note>();
  const notes = e.createDataEngine<Note>(noteKind, store, server, {
    scheduler: (_ms: number, run: () => void) => {
      runs.push(run);
    },
  });
  await notes.save({ id: "a", text: "hi" });
  await notes.delete("a");
  runs[0]?.();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  down.value = false;
  runs[1]?.();
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(server.deleted).toEqual(["a"]);
});
