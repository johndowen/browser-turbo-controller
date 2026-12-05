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

const fakeServer = (initial: Note[], failPull = false) => {
  let held = [...initial];
  const calls: string[] = [];
  return {
    calls,
    held: () => held,
    pull: async () => {
      calls.push("pull");
      if (failPull) throw new Error("down");
      return held;
    },
    push: async (_k: string, r: readonly Note[]) => {
      calls.push("push");
      held = [...r];
    },
  };
};
const byId = (a: Note, b: Note) => a.id.localeCompare(b.id);

it("929-S1 syncs both notes to device and server, pulling before pushing", async () => {
  const e = need();
  const server = fakeServer([{ id: "s", text: "server" }]);
  const store = e.memoryDeviceStore<Note>();
  const notes = e.createDataEngine<Note>(noteKind, store, server);
  await notes.save({ id: "d", text: "device" });
  await notes.sync();
  const both = [
    { id: "d", text: "device" },
    { id: "s", text: "server" },
  ];
  expect([...(await notes.list())].sort(byId)).toEqual(both);
  expect([...server.held()].sort(byId)).toEqual(both);
  expect(server.calls).toEqual(["pull", "push"]);
});

it("929-S2 lets the kind's merge decide a note changed on both sides", async () => {
  const e = need();
  const server = fakeServer([{ id: "a", text: "server" }]);
  const store = e.memoryDeviceStore<Note>();
  const kind = {
    ...noteKind,
    merge: (d: Note, s: Note) => ({ id: d.id, text: `${d.text}+${s.text}` }),
  };
  const notes = e.createDataEngine<Note>(kind, store, server);
  await notes.save({ id: "a", text: "device" });
  await notes.sync();
  const result = [{ id: "a", text: "device+server" }];
  expect(await notes.list()).toEqual(result);
  expect(server.held()).toEqual(result);
});

it("929-S3 pushes nothing and keeps device notes when the pull fails", async () => {
  const e = need();
  const server = fakeServer([{ id: "s", text: "server" }], true);
  const store = e.memoryDeviceStore<Note>();
  const notes = e.createDataEngine<Note>(noteKind, store, server);
  await notes.save({ id: "d", text: "device" });
  await notes.sync().catch(() => undefined);
  expect(server.calls).toEqual(["pull"]);
  expect(await notes.list()).toEqual([{ id: "d", text: "device" }]);
});
