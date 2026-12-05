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
const notFound = () => new (engine?.ServerNotFoundError ?? Error)("not found");

it("944-S1 counts a delete the server reports as not found as done", async () => {
  const e = need();
  const store = e.memoryDeviceStore<Note>({ note: [{ id: "a", text: "x" }] });
  const server = {
    pull: async (): Promise<Note[]> => [],
    push: async () => undefined,
    delete: async () => {
      throw notFound();
    },
  };
  const notes = e.createDataEngine<Note>(noteKind, store, server);
  await notes.delete("a");
  await notes.sync().catch(() => undefined);
  expect(await store.outbox.load("note.outbox")).toEqual([]);
  expect(notes.status()).toEqual({ state: "idle" });
});

it("944-S2 empties both outboxes when two devices delete the same note", async () => {
  const e = need();
  const held = new Set(["a"]);
  const server = {
    pull: async (): Promise<Note[]> => [],
    push: async () => undefined,
    delete: async (_k: string, id: string) => {
      if (!held.delete(id)) throw notFound();
    },
  };
  const make = () => {
    const store = e.memoryDeviceStore<Note>({ note: [{ id: "a", text: "x" }] });
    return { store, notes: e.createDataEngine<Note>(noteKind, store, server) };
  };
  const one = make();
  const two = make();
  await one.notes.delete("a");
  await two.notes.delete("a");
  await one.notes.sync().catch(() => undefined);
  await two.notes.sync().catch(() => undefined);
  for (const d of [one, two]) {
    expect(await d.store.outbox.load("note.outbox")).toEqual([]);
    expect(d.notes.status()).toEqual({ state: "idle" });
  }
});
