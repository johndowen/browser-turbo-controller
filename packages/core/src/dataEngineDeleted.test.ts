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
const fakeServer = () => {
  let held: Note[] = [];
  const pushes: Note[][] = [];
  return {
    pull: async () => held,
    push: async (_k: string, r: readonly Note[]) => {
      pushes.push([...r]);
      held = [...r];
    },
    pushes,
    forget: (id: string) => {
      held = held.filter((n) => n.id !== id);
    },
  };
};
const setup = () => {
  const e = need();
  const server = fakeServer();
  const notes = e.createDataEngine<Note>(
    noteKind,
    e.memoryDeviceStore<Note>(),
    server,
  );
  return { notes, server };
};
const ids = (list: readonly Note[]) => list.map((n) => n.id);

it("941-S1 removes a confirmed note the server no longer has and does not push it", async () => {
  const { notes, server } = setup();
  await notes.save({ id: "a", text: "x" });
  await notes.sync();
  server.forget("a");
  server.pushes.length = 0;
  await notes.sync();
  expect(ids(await notes.list())).toEqual([]);
  expect(server.pushes.flat()).toEqual([]);
});

it("941-S2 pushes a note the server never confirmed and keeps it, while a server-deleted one is not pushed", async () => {
  const { notes, server } = setup();
  await notes.save({ id: "old", text: "x" });
  await notes.sync();
  server.forget("old");
  await notes.save({ id: "a", text: "y" });
  server.pushes.length = 0;
  await notes.sync();
  expect(server.pushes.map(ids)).toEqual([["a"]]);
  expect(ids(await notes.list())).toEqual(["a"]);
});

it("941-S3 pushes only the new note when two others are confirmed", async () => {
  const { notes, server } = setup();
  await notes.save({ id: "a", text: "x" });
  await notes.save({ id: "b", text: "y" });
  await notes.sync();
  await notes.save({ id: "c", text: "z" });
  server.pushes.length = 0;
  await notes.sync();
  expect(server.pushes.map(ids)).toEqual([["c"]]);
});
