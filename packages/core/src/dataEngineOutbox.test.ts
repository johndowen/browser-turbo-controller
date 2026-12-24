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
  const notes = e.createDataEngine<Note>(noteKind, store, server, {
    clock: () => 1000,
  });
  await notes.save({ id: "a", text: "hi" });
  await notes.sync();
  return { notes, server, store };
};

it("931-S1 removes an unreachable-server delete from the list and queues it in the outbox", async () => {
  const down = { value: false };
  const { notes, store } = await setup(down);
  down.value = true;
  await notes.delete("a");
  expect(await notes.list()).toEqual([]);
  const outbox = await store.outbox.load("note.outbox");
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
  expect(await store.outbox.load("note.outbox")).toEqual([]);
  expect(await notes.list()).toEqual([]);
});

it("1877-S1 a delete is asked once per call and the entry keeps its count", async () => {
  const e = need();
  const asked: string[] = [];
  const deleted: string[] = [];
  const server = {
    pull: async (): Promise<Note[]> => [],
    push: async () => undefined,
    delete: async (_k: string, id: string) => {
      asked.push(id);
      if (id === "a") throw new Error("down");
      deleted.push(id);
    },
  };
  const store = e.memoryDeviceStore<Note>();
  const notes = e.createDataEngine<Note>(noteKind, store, server, {
    clock: () => 1000,
  });
  await notes.delete("a");
  await notes.delete("b");
  await notes.sync().then(
    () => {
      throw new Error("sync should reject");
    },
    () => undefined,
  );
  expect(deleted).toEqual(["b"]);
  expect(asked.filter((id) => id === "a")).toHaveLength(3);
  expect(await store.outbox.load("note.outbox")).toEqual([
    { id: "a", failures: 0, lastTriedAt: 1000 },
  ]);
});

it("1877-S3 the data engine holds no try count or wait of its own", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./dataEngine.ts", import.meta.url), "utf8");
  for (const word of ["backoffMs", "scheduler", "syncFailures", "failures + 1"])
    expect(src).not.toContain(word);
  expect(() =>
    readFileSync(new URL("./backoff.ts", import.meta.url), "utf8"),
  ).toThrow();
});
